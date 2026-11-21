# My Journey の通しテスト(2台の端末)。AIはモック、Supabase は「ユーザーごとに行を分ける偽のサーバー」で置き換える。
#  ・端末Aで書いた旅(Compass のこころが動くことも)を、同じアカウントの端末Bの My Journey で見られる
#  ・端末Bで「続きから再開」→ 書き足す → 端末Aで開くと取り込まれる
#  ・両方で別々に書いた(Aは未送信)→ 新しい方を本体に、Aの版は消さずに保管庫へ。クラウドは古い版で上書きされない
#  ・端末Bで「完了として残す」→ 端末Aでも完了として見える(いまの旅から移る)
#  ・クラウドに届かないときも、この端末の旅を見返せる
#  ・クラウドの Journey は1行だけ(重複しない)/ スマホ幅で横にはみ出さない / 画面のエラーなし
import os, json, time, uuid
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright
BASE = os.environ.get('BASE', 'http://localhost:3112')
results = []
def check(name, ok, info=''):
    results.append(ok); print(('PASS ' if ok else 'FAIL ') + name, info)

A = 'aaaaaaaa-0000-4000-8000-00000000000a'
def sess(uid):
    return {'access_token': 'tok-' + uid, 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': int(time.time()) + 3600, 'refresh_token': 'r-' + uid,
            'user': {'id': uid, 'is_anonymous': False, 'email': 'a@example.test', 'aud': 'authenticated', 'role': 'authenticated'}}
db = {}  # table -> {(uid, key): row}
down = {'a': False, 'b': False}
def uid_of(req):
    h = req.headers.get('authorization', '')
    return h[len('Bearer tok-'):] if h.startswith('Bearer tok-') else None
def eq(qs, k):
    v = qs.get(k, [None])[0]
    return v[3:] if v and v.startswith('eq.') else None

def make_handler(name):
    def handler(route, req):
        u = req.url
        if '/auth/v1/' in u:
            if '/user' in u: route.fulfill(json=sess(A)['user']); return
            route.fulfill(json=sess(A)); return
        if '/rest/v1/' not in u: route.fulfill(json=[]); return
        if down[name]: route.abort(); return
        pr = urlparse(u); table = pr.path.split('/rest/v1/')[1]; qs = parse_qs(pr.query)
        uid = uid_of(req); rows = db.setdefault(table, {})
        if req.method == 'GET':
            mine = [r for (o, _), r in rows.items() if o == uid]
            sel = qs.get('select', [''])[0]
            if table == 'journeys' and 'snapshot' in sel:
                k = eq(qs, 'idempotency_key')
                route.fulfill(json=[{'user_id': r['user_id'], 'snapshot': r['payload'].get('snapshot')} for r in mine if r['idempotency_key'] == k]); return
            if table == 'journeys' and 'summary' in sel:
                route.fulfill(json=[{'idempotency_key': r['idempotency_key'], 'user_id': r['user_id'], 'status': r.get('status', 'draft'), 'updated_at': r['updated_at'],
                                     'summary': r['payload'].get('summary'), 'client_updated_at': r['payload'].get('client_updated_at')} for r in mine if r.get('status') != 'deleted']); return
            route.fulfill(json=mine); return
        if not uid: route.fulfill(status=401, json={'message': 'no auth'}); return
        body = json.loads(req.post_data or '[]'); body = body if isinstance(body, list) else [body]
        out = []
        for r in body:
            k = (uid, r.get('idempotency_key')); prev = rows.get(k)
            # 0004 と同じ: Journey は payload.client_updated_at が古い更新を取りやめる(0行が返る)
            if table == 'journeys' and prev and prev['payload'].get('client_updated_at') and r.get('payload', {}).get('client_updated_at') \
                    and r['payload']['client_updated_at'] < prev['payload']['client_updated_at']:
                continue
            row = {**(prev or {}), **r, 'user_id': uid, 'id': (prev or {}).get('id') or str(uuid.uuid4()), 'updated_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())}
            row.setdefault('status', 'draft'); rows[k] = row; out.append(row)
        route.fulfill(json=(out[0] if out else None) if 'vnd.pgrst.object' in req.headers.get('accept', '') else out)
    return handler

def journeys():
    return [r for (o, _), r in db.get('journeys', {}).items() if o == A]
def snap_texts(r):
    return [m['content'] for m in r['payload']['snapshot']['messages'] if m['role'] == 'user']

with sync_playwright() as p:
    br = p.chromium.launch(**({'executable_path': os.environ['PW_CHROME']} if os.environ.get('PW_CHROME') else {}), args=['--no-sandbox'])
    errs = []
    seed = {'lunaria_intro_seen': '1', 'sb-x-auth-token': json.dumps(sess(A))}
    def device(name):
        ctx = br.new_context(viewport={'width': 390, 'height': 844})
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.route('http://x.test/**', make_handler(name))
        pg.add_init_script('if(!localStorage.getItem("e2e_seeded")){const s=%s;for(const k in s)localStorage.setItem(k,s[k]);localStorage.setItem("e2e_seeded","1")}' % json.dumps(seed))
        return ctx, pg
    # 待つときは Playwright の wait を使う(time.sleep だと偽サーバーの応答処理まで止まる)
    pump = []
    def wait(ms): pump[0].wait_for_timeout(ms)
    def until(f, sec=15):
        end = time.time() + sec
        while time.time() < end:
            try:
                if f(): return True
            except Exception: pass
            wait(200)
        return False
    no_overflow = lambda pg: pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1')
    def send(pg, text):
        n = pg.locator('text=AIの質問').count()
        pg.fill('textarea[aria-label="あなたの言葉"]', text); pg.click('button:text-is("送る")')
        until(lambda: pg.locator('text=AIの質問').count() > n)
    synced = lambda pg: 'クラウドと同期済み' in pg.inner_text('[data-testid=save-state]')
    def local_json(pg, key):
        return pg.evaluate('k => JSON.parse(localStorage.getItem(k) || "null")', f'lunaria_u:{A}:{key}')

    # ── 端末A: 旅を始めて、Compass に「こころが動くこと」を残す ──
    ca, a = device('a'); pump.append(a)
    a.goto(BASE + '/journey'); a.wait_for_selector('nav[aria-label="Journey の画面"]')
    send(a, '転職を考えている')
    a.click('nav button:text-is("Compass")'); a.wait_for_selector('h1:text-is("わたしのこころが動くこと")')
    check('compass opens without a plan (no prerequisite)', a.locator('text=どの画面から始めても大丈夫です').count() == 0)
    a.fill('input[aria-label="こころが動くこと"]', '作ること'); a.click('button:text-is("残す")'); a.wait_for_selector('[data-testid=heart-chip]')
    check('compass: own words confirmed', '作ること' in a.inner_text('[data-testid=hearts]'))
    check('compass: mobile no overflow', no_overflow(a))
    ok = until(lambda: journeys() and journeys()[0]['payload'].get('summary', {}).get('hearts') == ['作ること'] and synced(a))
    j = journeys()[0] if journeys() else {'payload': {}}
    check('A synced: summary + snapshot + client_updated_at in journeys.payload', ok and j['payload']['summary']['title'] == '転職を考えている'
          and j['payload']['snapshot']['id'] == j['idempotency_key'] and bool(j['payload'].get('client_updated_at')))
    check('hearts synced with source (user_statement)', ok and j['payload']['hearts'][0]['source_type'] == 'user_statement')
    jid = j.get('idempotency_key')

    a.click('[data-testid=to-my-journey]'); a.wait_for_selector('[data-testid=journey-card]')
    card = a.inner_text('[data-testid=journey-card]')
    check('A My Journey: card shows own words + current', '転職を考えている' in card and 'いまの旅' in card, card)
    check('A My Journey: heart box', '作ること' in a.inner_text('body'))
    check('A My Journey: mobile no overflow', no_overflow(a))

    # ── 端末B(同じアカウント・空の端末): クラウドの旅が見える → 開く → 続きから再開 ──
    cb, b = device('b')
    b.goto(BASE + '/journey/my'); b.wait_for_selector('[data-testid=journey-card]')
    cardb = b.inner_text('[data-testid=journey-card]')
    check('B sees A\'s journey from cloud', '転職を考えている' in cardb and 'クラウド' in cardb, cardb)
    check('B: one card (no duplicates)', b.locator('[data-testid=journey-card]').count() == 1)
    b.click('[data-testid=journey-card]'); b.wait_for_selector('button:text-is("続きから再開")')
    body = b.inner_text('body')
    check('B detail: then-words, compass, sections', all(x in body for x in ['転職を考えている', '作ること', 'Action Plan', 'Reflection']))
    check('B detail: mobile no overflow', no_overflow(b))
    b.click('button:text-is("続きから再開")'); b.wait_for_selector('nav[aria-label="Journey の画面"]')
    b.click('nav button:text-is("Explore")')
    check('B resumed: words are there', b.get_by_text('転職を考えている').count() >= 1)
    send(b, 'デザインを学びたい')
    check('B synced new words', until(lambda: 'デザインを学びたい' in snap_texts(journeys()[0]) and synced(b)))

    # ── 端末A: 開くと、Bで進めた内容が取り込まれる ──
    a.goto(BASE + '/journey'); a.wait_for_selector('nav[aria-label="Journey の画面"]')
    a.click('nav button:text-is("Explore")')
    check('A pulls B\'s progress', until(lambda: a.get_by_text('デザインを学びたい').count() >= 1))
    check('A notice: took in other device', '別の端末で進めた内容を取り込みました' in a.inner_text('body'))

    # ── 両方で別々に書いた(Aは未送信) → どちらも消さない ──
    down['a'] = True
    send(a, 'Aだけの言葉')
    until(lambda: 'Aだけの言葉' in json.dumps(local_json(a, 'lunaria_mvp_draft_v1:current') or {}), 5)
    wait(1200)
    b.goto(BASE + '/journey'); b.wait_for_selector('nav[aria-label="Journey の画面"]'); b.click('nav button:text-is("Explore")')
    send(b, 'Bだけの言葉')
    check('B synced while A offline', until(lambda: 'Bだけの言葉' in snap_texts(journeys()[0]) and synced(b)))
    down['a'] = False
    a.reload(); a.wait_for_selector('nav[aria-label="Journey の画面"]'); a.click('nav button:text-is("Explore")')
    check('A conflict: newer (B) becomes main', until(lambda: a.get_by_text('Bだけの言葉').count() >= 1))
    check('A conflict notice', until(lambda: 'この端末で書いていた版も消さずに' in a.inner_text('body')))
    arc = local_json(a, 'lunaria_mvp_draft_v1:archive') or []
    copy = [x for x in arc if x.get('conflictOf') == jid]
    check('A conflict: A\'s unsent words kept in archive copy', len(copy) == 1 and 'Aだけの言葉' in [m['content'] for m in copy[0]['messages']])
    wait(1500)
    check('cloud not overwritten by stale version / copy not uploaded', len(journeys()) == 1 and 'Bだけの言葉' in snap_texts(journeys()[0]) and 'Aだけの言葉' not in snap_texts(journeys()[0]),
          [snap_texts(r) for r in journeys()])

    # ── 端末B: 完了として残す ──
    b.goto(BASE + '/journey/my'); b.wait_for_selector('[data-testid=journey-card]')
    b.locator('[data-testid=journey-card]', has_text='いまの旅').click(); b.wait_for_selector('button:text-is("完了として残す")')
    b.click('button:text-is("完了として残す")'); b.click('button:text-is("完了として残す(確定)")'); b.wait_for_selector('text=完了として残しました')
    check('B completed synced (archived + summary completed)', until(lambda: journeys()[0]['status'] == 'archived' and journeys()[0]['payload']['summary']['status'] == 'completed'))
    b.click('a:text-is("← My Journey")'); b.wait_for_selector('[data-testid=journey-card]')
    check('B list: completed journey kept under past journeys', '完了' in b.locator('[data-testid=journey-card]').first.inner_text() and 'これまでの旅' in b.inner_text('body'))

    # ── 端末A: 完了が反映される ──
    a.goto(BASE + '/journey/my'); a.wait_for_selector('[data-testid=journey-card]')
    check('A list shows completion from cloud', until(lambda: any('完了' in c.inner_text() and '転職を考えている' in c.inner_text() for c in a.locator('[data-testid=journey-card]').all())))
    a.goto(BASE + '/journey'); a.wait_for_selector('nav[aria-label="Journey の画面"]')
    check('A: finished journey moved out of "current"', until(lambda: '別の端末で終えていたため' in a.inner_text('body')))
    cur = local_json(a, 'lunaria_mvp_draft_v1:current') or {}
    check('A: fresh current, finished one in archive', cur.get('messages') == [] and any(x['id'] == jid and x.get('endReason') == 'completed' for x in (local_json(a, 'lunaria_mvp_draft_v1:archive') or [])))

    # ── クラウドに届かない: この端末の旅を見返せる ──
    down['b'] = True
    b.goto(BASE + '/journey/my'); b.wait_for_selector('[data-testid=journey-card]')
    check('cloud down: list from this device', until(lambda: '転職を考えている' in b.inner_text('body') and 'この端末にある旅を表示しています' in b.inner_text('body')))
    b.locator('[data-testid=journey-card]').first.click(); b.wait_for_selector('text=Reflection')
    check('cloud down: detail opens from this device', 'デザインを学びたい' in b.inner_text('body') or '転職を考えている' in b.inner_text('body'))
    down['b'] = False

    check('no duplicate journey rows in cloud', len(journeys()) == 1, len(journeys()))
    check('no page errors', errs == [], errs[:3])
    br.close()
print(f'{sum(results)}/{len(results)} passed')
if not all(results): raise SystemExit(1)
