# Phase 4(仕様書)の通しテスト。AIはモック、Supabase は通信を横取り(実DB・有料APIは使わない)
#  1 Journal と Journey の記録が両方参照できる / 2 記録元と日付 / 3 別ユーザーが混ざらない / 4 重複しない
#  5 記録ゼロでも壊れない / 6 仮説の確認・編集・却下 / 7 却下した仮説が再利用されない / 8 Reflect から根拠の記録を開ける
#  9 Evolution の時系列 / 10 占星術なしで使える / 11 APIキーなし(モック) / 12 Journey が壊れていない(カード連携)
#  + 途中保存・再開 / 検索 / 訂正・削除の反映 / モバイル幅で横はみ出しなし
import os, json, time, uuid
from urllib.parse import quote
from playwright.sync_api import sync_playwright
BASE = os.environ.get('BASE', 'http://localhost:3112')
results = []
def check(name, ok, info=''):
    results.append(ok); print(('PASS ' if ok else 'FAIL ') + name, info)

SESSION = {'access_token': 'a.b.c', 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': int(time.time()) + 3600, 'refresh_token': 'r', 'user': {'id': 'u1', 'is_anonymous': True}}
CLOUD_MSGS = [
    # 別の端末で書いた本人の言葉(クラウドにだけある)
    {'id': 'c1', 'user_id': 'u1', 'idempotency_key': 'm_cloud', 'created_at': '2026-09-20T03:00:00Z', 'updated_at': '2026-09-20T03:00:00Z', 'status': 'confirmed', 'role': 'user', 'content': '別の端末で書いた、仕事の話', 'payload': {}},
    # 端末にもある同じ記録(重複させない)
    {'id': 'c2', 'user_id': 'u1', 'idempotency_key': 'm1', 'created_at': '2026-11-01T01:00:00Z', 'updated_at': '2026-11-01T01:00:00Z', 'status': 'confirmed', 'role': 'user', 'content': '転職するか迷っている。仕事が不安', 'payload': {}},
    # 他人の行(本来 RLS で返らない。返ってきても表示しないことを確かめる)
    {'id': 'c3', 'user_id': 'u2', 'idempotency_key': 'mx', 'created_at': '2026-10-02T01:00:00Z', 'updated_at': '2026-10-02T01:00:00Z', 'status': 'confirmed', 'role': 'user', 'content': '他人の秘密の言葉', 'payload': {}},
]
gets = []
def handler(route, req):
    u = req.url
    if '/auth/v1/' in u:
        route.fulfill(json=SESSION); return
    if '/rest/v1/' in u and req.method == 'GET':
        gets.append(u)
        route.fulfill(json=CLOUD_MSGS if '/rest/v1/conversation_messages' in u else []); return
    if '/rest/v1/' in u:
        body = json.loads(req.post_data or '[]'); rows = body if isinstance(body, list) else [body]
        out = [dict(r, id=r.get('id') or str(uuid.uuid4())) for r in rows]
        route.fulfill(json=out[0] if 'vnd.pgrst.object' in req.headers.get('accept', '') else out); return
    route.fulfill(json=[])

DRAFT = {
    'id': 'j_seed', 'createdAt': '2026-11-01T01:00:00Z', 'updatedAt': '2026-11-01T02:00:00Z', 'stage': 'discovery', 'guided': True,
    'messages': [
        {'id': 'm1', 'role': 'user', 'content': '転職するか迷っている。仕事が不安', 'at': '2026-11-01T01:00:00Z'},
        {'id': 'm2', 'role': 'ai', 'content': 'AIの質問(記録に入れない)', 'intent': '知りたいので', 'at': '2026-11-01T01:00:05Z'},
    ],
    'discovery': [{'id': 'd_held', 'kind': 'hesitation', 'text': '今の職場を離れるか', 'origin': 'statement', 'source': 'user_statement', 'quote': None, 'messageId': None, 'status': 'held', 'edited': False}],
}
SEED = {
    'lunaria_intro_seen': '1',
    'lunaria_note_2026-10-01': json.dumps({'kidzuki': '仕事が楽しい。新しい企画を任された', 'moodColor': 'hsl(40, 40%, 70%)', 'updatedAt': '2026-10-01T12:00:00Z'}),
    'lunaria_note_2026-10-15': json.dumps({'kidzuki': '散歩をした。穏やかな一日', 'updatedAt': '2026-10-15T12:00:00Z'}),
    'lunaria_note_2026-11-03': json.dumps({'negai': '家族との時間を大切にしたい。週末は休みたい', 'updatedAt': '2026-11-03T12:00:00Z'}),
    'lunaria_note_2026-11-04': json.dumps({'kidzuki': '', 'updatedAt': '2026-11-04T12:00:00Z'}),  # 本人が消した → 出さない
    'lunaria_mvp_draft_v1:current': json.dumps(DRAFT),
    # 同じ Journey が保管庫にも(重複させない)
    'lunaria_mvp_draft_v1:archive': json.dumps([dict(DRAFT, updatedAt='2026-11-01T01:30:00Z')]),
}

with sync_playwright() as p:
    b = p.chromium.launch(**({'executable_path': os.environ['PW_CHROME']} if os.environ.get('PW_CHROME') else {}), args=['--no-sandbox'])
    ai_mock = []
    def new_page(seed, session=True):
        ctx = b.new_context(viewport={'width': 390, 'height': 844})
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        def on_resp(r):
            if '/api/mvp/ai' in r.url:
                try: ai_mock.append(r.json().get('mock'))
                except Exception: pass
        pg.on('response', on_resp)
        pg.route('http://x.test/**', handler)
        init = {**seed}
        if session: init['sb-x-auth-token'] = json.dumps(SESSION)
        pg.add_init_script('if(!sessionStorage.getItem("seeded")){const s=%s;for(const k in s)localStorage.setItem(k,s[k]);sessionStorage.setItem("seeded","1")}' % json.dumps(init))
        return ctx, pg, errs
    def until(pg, f, sec=10):
        end = time.time() + sec
        while time.time() < end:
            try:
                if f(): return True
            except Exception: pass
            pg.wait_for_timeout(150)
        return False
    no_overflow = lambda pg: pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1')
    ids = lambda pg: pg.eval_on_selector_all('[data-record-id]', 'els => els.map(e => e.dataset.recordId)')

    # ── 1〜4: 統合履歴 ──
    ctx, pg, errs = new_page(SEED)
    pg.goto(BASE + '/history')
    until(pg, lambda: 'クラウドと' in pg.inner_text('body') or 'クラウドに同期済み' in pg.inner_text('body'))
    until(pg, lambda: 'journey:msg:m_cloud' in ids(pg))
    got = ids(pg)
    check('1 journal + journey records both listed', {'journal:2026-10-01', 'journey:msg:m1'} <= set(got), got)
    j = pg.locator('[data-record-id="journal:2026-10-01"]')
    m = pg.locator('[data-record-id="journey:msg:m1"]')
    check('2 source + date shown (Journal)', j.locator('[data-testid=rec-date]').inner_text() == '2026-10-01' and 'Journal' in j.locator('[data-testid=rec-source]').inner_text())
    check('2 source + date shown (Journey, JST)', m.locator('[data-testid=rec-date]').inner_text() == '2026-11-01' and 'Journey・Explore' in m.locator('[data-testid=rec-source]').inner_text())
    check('AI question not shown as a record', 'AIの質問(記録に入れない)' not in pg.inner_text('body'))
    check('emptied journal day not shown', 'journal:2026-11-04' not in got)
    check('3 other user\'s rows never shown', '他人の秘密の言葉' not in pg.inner_text('body'))
    check('3 cloud query filtered by user_id', any('user_id=eq.u1' in g for g in gets), gets[:1])
    check('own cloud-only record shown (other device)', 'journey:msg:m_cloud' in got)
    check('4 no duplicates (device current+archive+cloud)', len(got) == len(set(got)) and got.count('journey:msg:m1') == 1, got)
    pg.fill('input[aria-label="記録を検索"]', '散歩')
    check('search narrows results', until(pg, lambda: ids(pg) == ['journal:2026-10-15']), ids(pg))
    pg.fill('input[aria-label="記録を検索"]', '')
    pg.click('button[aria-pressed]:text-is("Journey")')
    check('source filter', until(pg, lambda: ids(pg) and all(i.startswith('journey:') for i in ids(pg))), ids(pg))
    check('mobile /history: no overflow', no_overflow(pg))
    check('bottom nav has 記録 entry', pg.locator('nav[aria-label="メインナビゲーション"] a[href="/history"]').count() == 1)

    # ── Reflect: 途中保存→再開 / 関連する過去の言葉 / AIの見方(モック)/ 根拠の記録を開く ──
    pg.goto(BASE + '/history/reflect')
    pg.fill('textarea[aria-label="いまの気持ち"]', '今日も仕事が不安で、眠れない')
    pg.reload()
    check('draft restored after reload (pause/resume)', until(pg, lambda: pg.input_value('textarea[aria-label="いまの気持ち"]') == '今日も仕事が不安で、眠れない') and pg.locator('text=前回の続きから').count() > 0)
    pg.click('button:text-is("記録に残して、過去と並べる")')
    pg.wait_for_selector('[data-testid=reflect-related]')
    rel = pg.eval_on_selector_all('[data-testid=reflect-related] [data-evidence]', 'els => els.map(e => e.dataset.evidence)')
    check('related past records shown with original words', 'journey:msg:m1' in rel and 'journal:2026-10-15' not in rel, rel)
    check('related record shows date + source', '2026-11-01' in pg.inner_text('[data-testid=reflect-related]') and 'Journey・Explore' in pg.inner_text('[data-testid=reflect-related]'))
    pg.click('button:text-is("AIの見方を見る")')
    pg.wait_for_selector('[data-hyp^="reflect:"]')
    card = pg.locator('[data-hyp^="reflect:"]')
    check('AI interpretation visually separated (AIの仮説 badge)', card.locator('text=AIの仮説').count() > 0)
    check('mock clearly labeled', pg.locator('text=モック応答です(実際のAIではありません)').count() > 0)
    qs = pg.locator('[data-testid=reflect-question] [class*=question]').inner_text()
    check('at most one question', (qs.count('？') + qs.count('?')) == 1, qs)
    check('no "you are this kind of person"', 'あなたは' not in card.inner_text() or 'な人です' not in card.inner_text())
    card.locator('button:text-is("しっくりくる")').click()
    check('6 hypothesis confirmable', until(pg, lambda: card.get_attribute('data-status') == 'confirmed'))
    pg.fill('textarea[aria-label="問いへの答え"]', '前は楽しかったのに')
    pg.click('button:text-is("答えを残す")')
    ev = card.locator('[data-evidence] a:text-is("この記録を開く")').first
    target = card.locator('[data-evidence]').first.get_attribute('data-evidence')
    ev.click()
    pg.wait_for_url('**/history?rec=*')
    check('8 evidence record opens from Reflect', until(pg, lambda: pg.locator(f'section[aria-label="選んだ記録"] [data-record-id="{target}"]').count() == 1), target)
    pg.goto(BASE + '/history')
    until(pg, lambda: any(i.startswith('reflect:') for i in ids(pg)))
    rid = [i for i in ids(pg) if i.startswith('reflect:')]
    check('reflect entry becomes part of history (with answer)', len(rid) == 1 and '前は楽しかったのに' in pg.locator(f'[data-record-id="{rid[0]}"]').inner_text(), rid)

    # 訂正と削除の反映
    pg.goto(BASE + '/history/reflect')
    pg.wait_for_selector('[data-reflect-id]')
    pg.click('[data-reflect-id] button:text-is("訂正する")')
    pg.fill('textarea[aria-label="Reflect を訂正"]', '今日も仕事が不安。訂正した')
    pg.click('button:text-is("訂正を保存")')
    pg.goto(BASE + '/history?rec=' + quote(rid[0]))
    check('correction reflected in history', until(pg, lambda: '訂正した' in pg.inner_text('section[aria-label="選んだ記録"]')))
    check('mobile /history/reflect: no overflow', no_overflow(pg))

    # ── Discovery: 候補(仮説)・根拠つき・確認/編集/却下/保留・却下は再提案しない・Journey のカードへ ──
    pg.goto(BASE + '/history/discovery')
    pg.click('button:text-is("記録から候補を探す")')
    pg.wait_for_selector('[data-hyp]')
    keys = pg.eval_on_selector_all('[data-hyp]', 'els => els.map(e => e.dataset.hyp)')
    check('discovery candidates with evidence', len(keys) >= 2 and all(pg.locator(f'[data-hyp="{k}"] [data-evidence]').count() >= 1 for k in keys), keys)
    check('candidates presented as hypotheses', all(pg.locator(f'[data-hyp="{k}"]').locator('text=AIの仮説').count() > 0 for k in keys))
    theme = 'theme:仕事' if 'theme:仕事' in keys else [k for k in keys if k.startswith('theme:')][0]
    others = [k for k in keys if k != theme]
    pg.locator(f'[data-hyp="{theme}"] button:text-is("違う(却下)")').click()
    pg.click('button:text-is("却下した候補(1)")')
    check('6 hypothesis rejectable', until(pg, lambda: pg.get_attribute(f'[data-hyp="{theme}"]', 'data-status') == 'rejected'))
    pg.click('button:text-is("記録から候補を探す")')
    until(pg, lambda: pg.locator('[data-testid=disc-note]').count() > 0, 5)
    check('7 rejected candidate not re-proposed', pg.locator(f'[data-hyp="{theme}"]').count() == 1 and pg.get_attribute(f'[data-hyp="{theme}"]', 'data-status') == 'rejected')
    e1 = others[0]
    pg.locator(f'[data-hyp="{e1}"] button:text-is("書き直す")').click()
    pg.fill(f'[data-hyp="{e1}"] textarea[aria-label="仮説を書き直す"]', '仕事への気持ちは、時期で揺れている')
    pg.locator(f'[data-hyp="{e1}"] button:text-is("この言葉で残す")').click()
    check('6 hypothesis editable (becomes user wording, AI original kept)', until(pg, lambda: pg.get_attribute(f'[data-hyp="{e1}"]', 'data-status') == 'confirmed') and '元のAIの文' in pg.inner_text(f'[data-hyp="{e1}"]'))
    # 別の見方
    pg.locator(f'[data-hyp="{e1}"] button:text-is("別の見方を見る(任意)")').click()
    pg.wait_for_selector(f'[data-hyp="{e1}"] >> text=どれでもない')
    nopt = pg.locator(f'[data-hyp="{e1}"] label').count()
    check('other perspectives: 3-4 + none/not sure/own', nopt >= 5 and pg.locator(f'[data-hyp="{e1}"] input[aria-label="自分の言葉で書く"]').count() == 1, nopt)
    pg.locator(f'[data-hyp="{e1}"] label').first.click()
    pg.locator(f'[data-hyp="{e1}"] button:text-is("この見方を残す")').click()
    check('chosen perspective recorded', until(pg, lambda: '別の見方:' in pg.inner_text(f'[data-hyp="{e1}"]')))
    if len(others) > 1:
        pg.locator(f'[data-hyp="{others[1]}"] button:text-is("保留")').click()
    # Journey のカードへ
    pg.locator(f'[data-hyp="{e1}"] select[aria-label="送るカードの種類"]').select_option('wish')
    pg.locator(f'[data-hyp="{e1}"] button:text-is("Journey のカードに送る")').click()
    check('sent to Journey card', until(pg, lambda: 'Journey の Discovery にカードとして送りました' in pg.inner_text(f'[data-hyp="{e1}"]')))
    check('mobile /history/discovery: no overflow', no_overflow(pg))

    # ── Evolution: 時系列・評価しない・確認した気づきだけ・却下は使わない・保留といまの考え ──
    pg.goto(BASE + '/history/evolution')
    pg.wait_for_selector('[data-testid=evo-timeline]')
    periods = pg.eval_on_selector_all('[data-period]', 'els => els.map(e => e.dataset.period)')
    check('9 timeline in chronological order', periods == sorted(periods) and len(periods) >= 2, periods)
    tl = pg.inner_text('[data-testid=evo-timeline]') + pg.inner_text('[data-testid=evo-themes]')
    check('no evaluation words in trends', not any(w in tl for w in ['成長し', '後退し', '良くなっ', '悪くなっ', '正解', '不正解']))
    vals = pg.inner_text('[data-testid=evo-values]')
    check('confirmed (edited) insight shown as yours', '仕事への気持ちは、時期で揺れている' in vals)
    check('7 rejected hypothesis not used as a value', pg.locator(f'[data-testid=evo-values] [data-fact="{theme}"]').count() == 0 and pg.locator(f'[data-testid=evo-themes]').inner_text().count('「仕事」という言葉') == 0)
    check('own value sentence quoted', '家族との時間を大切にしたい。' in vals)
    check('wish/constraint words over time', '週末は休みたい' in pg.inner_text('[data-testid=evo-wishes]'))
    held = pg.inner_text('[data-testid=evo-held]')
    check('held choices listed (Journey held card)', '今の職場を離れるか' in held)
    pg.locator('[data-held="card:d_held"] textarea[aria-label="いまの考え"]').fill('いまは、もう少し続けてみたい')
    pg.locator('[data-held="card:d_held"] button:text-is("いまの考えを残す")').click()
    pg.reload(); pg.wait_for_selector('[data-testid=evo-held]')
    check('current thoughts on held choice saved', 'いまは、もう少し続けてみたい' in pg.inner_text('[data-held="card:d_held"]'))
    check('mobile /history/evolution: no overflow', no_overflow(pg))

    # ── 12: Journey が壊れていない + カード連携 ──
    pg.goto(BASE + '/journey'); pg.wait_for_selector('nav[aria-label="Journey の画面"]')
    pg.click('nav button:text-is("Discovery")')
    body = pg.inner_text('body')
    check('12 Journey opens with existing data', '今の職場を離れるか' in body)
    check('sent card arrives unconfirmed in Journey', '仕事への気持ちは、時期で揺れている' in body and '未確認' in body)
    pg.click('nav button:text-is("Reflect")')
    check('Journey Reflect links to history reflect', pg.locator('a[href="/history/reflect"]').count() >= 1)
    check('no page errors (seeded user)', not errs, errs)
    ctx.close()

    # ── 5 / 10 / 11: 記録ゼロ・占星術なし・未ログイン ──
    ctx, pg, errs = new_page({'lunaria_intro_seen': '1'}, session=False)
    for path in ['/history', '/history/reflect', '/history/evolution', '/history/discovery']:
        pg.goto(BASE + path); pg.wait_for_timeout(600)
        check(f'5/10 zero records, no astrology: {path} renders', pg.url.endswith(path) and pg.locator('h1').count() == 1 and no_overflow(pg), pg.url)
    pg.goto(BASE + '/history')
    check('5 empty state message', until(pg, lambda: pg.locator('text=まだ記録はありません').count() > 0))
    check('10 no birth data needed (copy)', '占星術や生年月日の入力は必要ありません' in pg.inner_text('body'))
    pg.goto(BASE + '/history/reflect')
    check('5 reflect: start from free writing', until(pg, lambda: pg.locator('[data-testid=reflect-empty]').count() == 1))
    pg.fill('textarea[aria-label="いまの気持ち"]', 'はじめて書いてみる')
    pg.click('button:text-is("記録に残して、過去と並べる")')
    check('5 reflect with zero past works', until(pg, lambda: pg.locator('[data-testid=reflect-nopast]').count() == 1))
    pg.goto(BASE + '/history/evolution')
    check('5 evolution: no forced trends with 1 record', until(pg, lambda: pg.locator('[data-testid=evo-insufficient]').count() == 1) and pg.locator('[data-testid=evo-timeline]').count() == 0)
    pg.goto(BASE + '/history/discovery')
    check('discovery: insufficient data → button disabled', until(pg, lambda: pg.locator('[data-testid=disc-insufficient]').count() == 1) and pg.is_disabled('button:text-is("記録から候補を探す")'))
    pg.goto(BASE + '/reflection')
    check('10 old monthly reflection offers non-astrology route', pg.locator('a[href="/history/reflect"]').count() >= 1)
    check('no page errors (empty user)', not errs, errs)
    ctx.close()
    check('11 all AI responses were mock (no API key)', len(ai_mock) > 0 and all(x is True for x in ai_mock), ai_mock)
    b.close()

print(f'{sum(results)}/{len(results)} passed')
raise SystemExit(0 if all(results) else 1)
