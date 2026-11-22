# Phase 5 の通しテスト。AIはモック、Supabase は「ユーザーごとに行を分ける偽のサーバー」(RLS 相当)で置き換える。
#  ・同一端末で A / B / 未ログインの記録が混ざらない(切り替え・ログアウトで画面の状態も破棄)
#  ・未ログインの記録の引き継ぎは明示的な確認が必要
#  ・Journal(引き継いだもの)と Reflect の同期 → 別端末で復元
#  ・通信失敗 → 再試行が必要 → 再試行で同期済み。重複しない
#  ・Discovery の正式名称と旧データ(possibility)の表示
#  ・AI の回数制限の表示 / APIキーなしのモック
import os, json, time, uuid
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright
BASE = os.environ.get('BASE', 'http://localhost:3112')
results = []
def check(name, ok, info=''):
    results.append(ok); print(('PASS ' if ok else 'FAIL ') + name, info)

A, B = 'aaaaaaaa-0000-4000-8000-00000000000a', 'bbbbbbbb-0000-4000-8000-00000000000b'
def sess(uid, anon=False, email=None):
    return {'access_token': 'tok-' + uid, 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': int(time.time()) + 3600, 'refresh_token': 'r-' + uid,
            'user': {'id': uid, 'is_anonymous': anon, 'email': email, 'aud': 'authenticated', 'role': 'authenticated'}}
db = {}          # table -> {(uid, key): row}
net = {'fail': False}
posts = []
def uid_of(req):
    h = req.headers.get('authorization', '')
    return h[len('Bearer tok-'):] if h.startswith('Bearer tok-') else None
def handler(route, req):
    u = req.url
    if '/auth/v1/' in u:
        if '/signup' in u: route.fulfill(json=sess('anon-' + uuid.uuid4().hex[:8], anon=True)); return
        if '/logout' in u: route.fulfill(status=204, body=''); return
        if '/user' in u:
            uid = uid_of(req); route.fulfill(json=sess(uid)['user'] if uid else {}, status=200 if uid else 401); return
        route.fulfill(json=sess(A)); return
    if '/rest/v1/' not in u: route.fulfill(json=[]); return
    if net['fail']: route.abort(); return
    table = urlparse(u).path.split('/rest/v1/')[1]
    uid = uid_of(req)
    rows = db.setdefault(table, {})
    if req.method == 'GET':
        route.fulfill(json=[r for (o, _), r in rows.items() if o == uid]); return
    if not uid: route.fulfill(status=401, json={'message': 'no auth'}); return
    body = json.loads(req.post_data or '[]'); body = body if isinstance(body, list) else [body]
    ignore = 'ignore-duplicates' in req.headers.get('prefer', '')
    out = []
    for r in body:
        k = (uid, r.get('idempotency_key')); prev = rows.get(k)
        posts.append((table, uid, r.get('idempotency_key')))
        if prev and ignore: out.append(prev); continue
        if prev and prev.get('client_updated_at') and r.get('client_updated_at') and r['client_updated_at'] < prev['client_updated_at']: out.append(prev); continue  # keep_newer
        row = {**(prev or {}), **r, 'user_id': uid, 'id': (prev or {}).get('id') or str(uuid.uuid4()), 'created_at': (prev or {}).get('created_at') or '2026-11-15T00:00:00Z'}
        row.setdefault('status', 'confirmed'); rows[k] = row; out.append(row)
    if 'return=representation' in req.headers.get('prefer', ''):
        route.fulfill(json=out[0] if 'vnd.pgrst.object' in req.headers.get('accept', '') else out)
    else:
        route.fulfill(status=201, body='')

with sync_playwright() as p:
    br = p.chromium.launch(**({'executable_path': os.environ['PW_CHROME']} if os.environ.get('PW_CHROME') else {}), args=['--no-sandbox'])
    errs = []
    def device(init):
        ctx = br.new_context(viewport={'width': 390, 'height': 844})
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.route('http://x.test/**', handler)
        pg.add_init_script('if(!localStorage.getItem("e2e_seeded")){const s=%s;for(const k in s)localStorage.setItem(k,s[k]);localStorage.setItem("e2e_seeded","1")}' % json.dumps({'lunaria_intro_seen': '1', **init}))
        return ctx, pg
    def until(pg, f, sec=12):
        end = time.time() + sec
        while time.time() < end:
            try:
                if f(): return True
            except Exception: pass
            pg.wait_for_timeout(200)
        return False
    ids = lambda pg: pg.eval_on_selector_all('[data-record-id]', 'els => els.map(e => e.dataset.recordId)')
    badge = lambda pg: pg.inner_text('[data-testid=records-sync]')
    rows_of = lambda table, uid: [r for (o, _), r in db.get(table, {}).items() if o == uid]

    # ── 未ログインで書いた記録がある端末に、A がログインしている ──
    GUEST_NOTE = json.dumps({'kidzuki': '未ログインで書いた散歩の記録', 'updatedAt': '2026-11-01T12:00:00Z'})
    ctx, pg = device({'lunaria_note_2026-11-01': GUEST_NOTE, 'sb-x-auth-token': json.dumps(sess(A, email='a@example.test'))})
    pg.goto(BASE + '/history')
    until(pg, lambda: pg.locator('[data-testid=rec-count]').inner_text() != '読み込んでいます…')
    check('A does not see guest records before confirming', 'journal:2026-11-01' not in ids(pg) and '未ログインで書いた' not in pg.inner_text('body'))
    check('adoption prompt shown (no automatic linking)', until(pg, lambda: pg.locator('[data-testid=adopt-banner]').count() == 1))
    pg.click('[data-testid=adopt-banner] a')
    pg.wait_for_selector('[data-testid=adopt-card]')
    check('account page shows login state', 'ログイン中' in pg.inner_text('[data-testid=account-state]'))
    check('adoption card summarizes guest records', 'Journal 1日分' in pg.inner_text('[data-testid=adopt-card]'))
    pg.click('button:text-is("このアカウントに引き継ぐ")')
    check('explicit adoption succeeds', until(pg, lambda: '引き継ぎました' in pg.inner_text('[data-testid=account-msg]')))
    pg.goto(BASE + '/history')
    check('adopted record now visible to A', until(pg, lambda: 'journal:2026-11-01' in ids(pg)))
    check('banner gone after adopting', pg.locator('[data-testid=adopt-banner]').count() == 0)
    check('adopted journal synced to A (sync state)', until(pg, lambda: '同期済み' in badge(pg), 15), badge(pg))
    check('A journal row in cloud', until(pg, lambda: any(r.get('idempotency_key') == 'journal:2026-11-01' for r in rows_of('journal_entries', A)), 15))
    # Reflect を書く → 同期
    pg.goto(BASE + '/history/reflect')
    pg.fill('textarea[aria-label="いまの気持ち"]', 'A が書いた、いまの気持ち')
    pg.click('button:text-is("記録に残して、過去と並べる")')
    check('reflect synced to A', until(pg, lambda: any(r.get('content') == 'A が書いた、いまの気持ち' for r in rows_of('reflect_entries', A)), 15))
    # AI(モック)
    pg.click('button:text-is("AIの見方を見る")') if pg.locator('button:text-is("AIの見方を見る")').count() else None
    check('mock AI works without API key', until(pg, lambda: pg.locator('text=モック応答です(実際のAIではありません)').count() > 0 or pg.locator('[data-testid=reflect-noview]').count() > 0))

    # ── 同じ端末で B に切り替える ──
    pg.evaluate('t => localStorage.setItem("sb-x-auth-token", t)', json.dumps(sess(B, email='b@example.test')))
    pg.goto(BASE + '/history')
    until(pg, lambda: pg.locator('[data-testid=rec-count]').count() == 0 or pg.locator('text=まだ記録はありません').count() > 0)
    body = pg.inner_text('body')
    check('B sees none of A\'s records', 'A が書いた' not in body and '散歩の記録' not in body and ids(pg) == [], ids(pg))
    check('B is not asked to adopt A\'s (already adopted) records', pg.locator('[data-testid=adopt-banner]').count() == 0)
    pg.goto(BASE + '/history/reflect')
    pg.wait_for_selector('textarea[aria-label="いまの気持ち"]')
    check('B reflect page has no A history', 'A が書いた' not in pg.inner_text('body'))
    pg.fill('textarea[aria-label="いまの気持ち"]', 'B の気持ち')
    pg.click('button:text-is("記録に残して、過去と並べる")')
    check('B reflect stored under B only', until(pg, lambda: any(r.get('content') == 'B の気持ち' for r in rows_of('reflect_entries', B)), 15) and not any(r.get('content') == 'B の気持ち' for r in rows_of('reflect_entries', A)))
    # ── ログアウト: 画面の状態を捨てる ──
    pg.goto(BASE + '/account')
    pg.click('button:text-is("ログアウト")'); pg.click('button:text-is("ログアウトする")')
    ok_out = until(pg, lambda: '未ログイン' in pg.inner_text('[data-testid=account-state]'))
    check('logout returns to guest state', ok_out, '' if ok_out else (pg.url, pg.locator('[data-testid=account-state]').all_inner_texts(), pg.evaluate('Object.keys(localStorage)')))
    pg.goto(BASE + '/history')
    until(pg, lambda: pg.locator('text=まだ記録はありません').count() > 0)
    body = pg.inner_text('body')
    check('after logout, neither A nor B records are shown', 'B の気持ち' not in body and 'A が書いた' not in body)
    # A に戻ると A の記録だけ
    pg.evaluate('t => localStorage.setItem("sb-x-auth-token", t)', json.dumps(sess(A)))
    pg.goto(BASE + '/history')
    check('A sees own records again (device data kept per account)', until(pg, lambda: 'journal:2026-11-01' in ids(pg)) and 'B の気持ち' not in pg.inner_text('body'))
    ctx.close()

    # ── 別の端末で A がログイン → クラウドから復元 ──
    ctx, pg = device({'sb-x-auth-token': json.dumps(sess(A))})
    pg.goto(BASE + '/history')
    check('restore on new device: Journal', until(pg, lambda: 'journal:2026-11-01' in ids(pg), 20), ids(pg))
    check('restore on new device: Reflect', until(pg, lambda: any(i.startswith('reflect:') for i in ids(pg)), 10))
    check('restored records have no B data', 'B の気持ち' not in pg.inner_text('body'))
    # ── 通信失敗 → 再試行が必要 → 再試行 → 重複しない ──
    net['fail'] = True
    pg.goto(BASE + '/history/reflect')
    pg.fill('textarea[aria-label="いまの気持ち"]', 'オフラインで書いた言葉')
    pg.click('button:text-is("記録に残して、過去と並べる")')
    pg.goto(BASE + '/history')
    check('offline: saved on device', until(pg, lambda: 'オフラインで書いた言葉' in pg.inner_text('body')))
    check('offline: retry needed shown', until(pg, lambda: '再試行が必要' in badge(pg), 15), badge(pg))
    net['fail'] = False
    pg.click('button:text-is("もう一度同期する")')
    check('retry succeeds', until(pg, lambda: '同期済み' in badge(pg), 15), badge(pg))
    pg.click('nav[aria-label="記録の画面"] a:text-is("記録")')
    for _ in range(2):
        pg.evaluate('window.dispatchEvent(new CustomEvent("lunaria:sync-now"))'); pg.wait_for_timeout(1500)
    n_off = [r for r in rows_of('reflect_entries', A) if r.get('content') == 'オフラインで書いた言葉']
    check('no duplicate rows after retries', len(n_off) == 1 and len(rows_of('journal_entries', A)) == 1, (len(n_off), len(rows_of('journal_entries', A))))

    # ── Discovery: 正式名称 + 旧データ ──
    legacy = {'id': 'j_legacy', 'createdAt': '2026-10-01T00:00:00Z', 'updatedAt': '2026-10-01T00:00:00Z', 'stage': 'discovery', 'guided': True,
              'messages': [{'id': 'm1', 'role': 'user', 'content': '転職するか迷っている', 'at': '2026-10-01T00:00:00Z'}],
              'discovery': [{'id': 'd1', 'kind': 'possibility', 'text': '旧データの可能性カード', 'origin': 'ai_hypothesis', 'source': 'ai_hypothesis', 'quote': None, 'messageId': None, 'status': 'draft', 'edited': False},
                            {'id': 'd2', 'kind': 'hesitation', 'text': '旧データの迷いカード', 'origin': 'statement', 'source': 'user_statement', 'quote': None, 'messageId': None, 'status': 'confirmed', 'edited': False}]}
    pg.evaluate('([k, v]) => localStorage.setItem(k, v)', [f'lunaria_u:{A}:lunaria_mvp_draft_v1:current', json.dumps(legacy)])
    pg.goto(BASE + '/journey'); pg.wait_for_selector('nav[aria-label="Journey の画面"]')
    pg.click('nav button:text-is("Discovery")')
    heads = pg.eval_on_selector_all('strong', 'els => els.map(e => e.textContent)')
    check('discovery uses 願い/制約/詰み/天秤/空白', all(h in heads for h in ['願い', '制約', '詰み', '天秤', '空白']) and '迷い' not in heads and '可能性の仮説' not in heads, heads)
    sec = lambda name: pg.locator('div', has=pg.locator(f'strong:text-is("{name}")')).last.inner_text()
    check('legacy possibility card shown under 空白', '旧データの可能性カード' in sec('空白'))
    check('legacy hesitation card shown under 詰み', '旧データの迷いカード' in sec('詰み'))
    check('custom card can be 天秤', pg.locator('select[aria-label="種類"] option:text-is("天秤")').count() == 1)
    # ── AI の回数制限の表示 ──
    pg.route('**/api/mvp/ai', lambda r, q: r.fulfill(status=429, json={'error': 'rate_limited'}, headers={'Retry-After': '60'}))
    pg.goto(BASE + '/history/discovery')
    pg.wait_for_timeout(500)
    pg.locator('button:text-is("別の見方を見る(任意)")').first.click() if pg.locator('button:text-is("別の見方を見る(任意)")').count() else pg.goto(BASE + '/journey')
    if pg.url.endswith('/journey'):
        pg.click('nav button:text-is("Explore")'); pg.fill('textarea[aria-label="あなたの言葉"]', '回数制限の確認'); pg.click('button:text-is("送る")')
    check('rate-limit notice shown, input kept', until(pg, lambda: pg.locator('[data-testid=ai-limit]').count() == 1))
    check('no page errors', not errs, errs)
    ctx.close()

    # ── 占星術・Journal の画面が壊れていない(未ログイン) ──
    ctx, pg = device({})
    for path in ['/', '/calendar', '/chart', '/reflection', '/journey', '/account', '/login']:
        pg.goto(BASE + path); pg.wait_for_timeout(500)
        check(f'page renders: {path}', pg.locator('body').inner_text().strip() != '' and not errs, errs[-1:] if errs else '')
    # 星読み・今日のメッセージは一時的に非表示(lib/features.ts)
    for path in ['/fortune', '/result/x']:
        pg.goto(BASE + path); pg.wait_for_timeout(300)
        check(f'hidden page redirects home: {path}', '/fortune' not in pg.url and '/result' not in pg.url, pg.url)
    pg.goto(BASE + '/calendar'); pg.wait_for_selector('nav[aria-label="メインナビゲーション"]')
    check('bottom nav has no 星読み', '星読み' not in pg.inner_text('nav[aria-label="メインナビゲーション"]'))
    check('/api/reading disabled', pg.request.post(BASE + '/api/reading', data={'star': 'x'}).status == 404)
    check('/api/daily disabled', pg.request.get(BASE + '/api/daily').status == 404)
    ctx.close()
    br.close()

print(f'{sum(results)}/{len(results)} passed')
raise SystemExit(0 if all(results) else 1)
