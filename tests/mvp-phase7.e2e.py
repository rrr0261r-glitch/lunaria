# Phase 2 仕上げ + Phase 3 の通しテスト(AIはモック、Supabase は通信を横取り。実DB・有料APIは使わない)
#  ・8画面の自由移動 / 前提の案内 / 初回の提案
#  ・APIキー無しのモック表示 / 1回1問と質問意図
#  ・別の見方を見る(3〜4件 + どれでもない/わからない/自分で書く) → Discovery へ・同期
#  ・休止 → 再読込しても休止 → 再開 / 決めずに終える → 保管 → 再開(データが消えない)
#  ・保存状態(同期待ち/同期済み/再試行が必要)と再試行
#  ・Journal の根拠参照(本人が選んだときだけ)
#  ・Journal 回帰: 今日と暦が互いの内容を消さない / 変更履歴が残る
#  ・モバイル幅で横はみ出しなし
import os, json, time, uuid, datetime
from playwright.sync_api import sync_playwright
BASE=os.environ.get('BASE','http://localhost:3112')
posts={}; fail_rest=[False]
results=[]
def check(name, ok, info=''):
    results.append(ok); print(('PASS ' if ok else 'FAIL ')+name, info)
def handler(route, req):
    u=req.url
    if '/auth/v1/' in u:
        route.fulfill(json={'access_token':'a.b.c','token_type':'bearer','expires_in':3600,'expires_at':int(time.time())+3600,'refresh_token':'r','user':{'id':'u1','is_anonymous':True}}); return
    if '/rest/v1/' in u and req.method=='POST':
        if fail_rest[0]: route.fulfill(status=500,json={'message':'boom'}); return
        t=u.split('/rest/v1/')[1].split('?')[0]
        body=json.loads(req.post_data or '[]'); rows=body if isinstance(body,list) else [body]
        out=[]
        for r in rows:
            r=dict(r); prev=posts.setdefault(t,{}).get(r.get('idempotency_key'))
            r.setdefault('id', prev['id'] if prev else str(uuid.uuid4())); posts[t][r.get('idempotency_key')]=r; out.append(r)
        route.fulfill(json=out[0] if 'vnd.pgrst.object' in req.headers.get('accept','') else out); return
    route.fulfill(json=[])

with sync_playwright() as p:
    b=p.chromium.launch(**({'executable_path':os.environ['PW_CHROME']} if os.environ.get('PW_CHROME') else {}),args=['--no-sandbox'])
    ctx=b.new_context(viewport={'width':390,'height':844})
    pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.route('http://x.test/**',handler)
    sess={'access_token':'a.b.c','token_type':'bearer','expires_in':3600,'expires_at':int(time.time())+3600,'refresh_token':'r','user':{'id':'u1','is_anonymous':True}}
    pg.add_init_script("localStorage.getItem('sb-x-auth-token')||localStorage.setItem('sb-x-auth-token',%s);localStorage.setItem('lunaria_intro_seen','1')" % json.dumps(json.dumps(sess)))
    def until(f,sec=15):
        end=time.time()+sec
        while time.time()<end:
            try:
                if f(): return True
            except Exception: pass
            pg.wait_for_timeout(200)
        return False
    def no_overflow():
        return pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1')
    state=lambda: pg.inner_text('[data-testid=save-state]')

    # ── 自由移動(まだ何も無い状態で 8 画面すべて開ける) ──
    pg.goto(BASE+'/journey'); pg.wait_for_selector('nav[aria-label="Journey の画面"]')
    check('fresh journey: first-time hint', pg.locator('text=はじめての方へ').count()>0)
    check('save state: local', '端末に保存済み' in state(), state())
    names=['Explore','Discovery','Future','Strategy','Plan','Compass','Reflect','Evolution']
    gated=[]; opened=[]
    for n in names:
        pg.click(f'nav button:text-is("{n}")'); pg.wait_for_timeout(150)
        cur=pg.get_attribute(f'nav button:text-is("{n}")','aria-current')
        if pg.locator('text=どの画面から始めても大丈夫です').count()>0: gated.append(n)
        opened.append(cur=='step')
        if not no_overflow(): check(f'mobile {n}: no overflow', False)
    check('all 8 stages reachable', all(opened), opened)
    check('stages without prerequisites show guidance (not errors)', gated==['Strategy','Plan','Reflect'], gated)
    pg.click('nav button:text-is("Strategy")'); pg.click('button:text-is("Future を開く")')
    check('guidance button moves to the needed stage', pg.get_attribute('nav button:text-is("Future")','aria-current')=='step')
    pg.click('nav button:text-is("Explore")')

    # ── First Compass(Explore): 本人の言葉が先 → 1回1問 + 意図 / モック表示 ──
    check('no AI question before the user speaks', pg.locator('text=AIの質問').count()==0)
    pg.fill('textarea[aria-label="あなたの言葉"]','転職するか迷っている。今の職場も嫌いではない'); pg.click('button:text-is("送る")')
    pg.wait_for_selector('text=AIの質問')
    q=pg.locator('[class*=question]').last.inner_text()
    check('one question per turn', (q.count('？')+q.count('?'))==1, q)
    check('question intent shown', pg.locator('[class*=intent]').count()>0)
    check('mock responses clearly labeled', pg.locator('text=モック応答です(実際のAIではありません)').count()>0)
    check('save state reaches synced', until(lambda: '同期済み' in state()), state())
    check('suggestions hidden once the user navigated freely', pg.locator('text=次に開けそうな画面').count()==0)

    # ── 別の見方を見る ──
    pg.click('button:text-is("別の見方を見る")'); pg.wait_for_selector('[aria-label="別の見方"] input[type=checkbox]')
    boxes=pg.locator('[aria-label="別の見方"] label').count()
    check('3-4 perspectives + none/not sure', 5<=boxes<=6, boxes)
    check('has none / not sure / own', pg.locator('text=どれでもない').count()>0 and pg.locator('text=わからない').count()>0 and pg.locator('input[aria-label="自分の言葉で書く"]').count()>0)
    check('labelled as AI hypothesis', pg.locator('text=別の見方(AIの仮説)').count()>0)
    pg.locator('[aria-label="別の見方"] label').nth(0).click()
    pg.fill('input[aria-label="自分の言葉で書く"]','変化が怖いだけかもしれない')
    pg.click('button:text-is("これで記録する")')
    check('perspective recorded', pg.locator('text=記録しました。選ばなくても').count()>0)
    pg.click('nav button:text-is("Discovery")')
    pg.wait_for_selector('text=言葉を、分けてみました')
    check('chosen perspective -> discovery as AI hypothesis (approved)', pg.locator('text=時期の影響が大きいのかもしれない').count()>0)
    check('own words -> discovery as user statement', pg.locator('text=変化が怖いだけかもしれない').count()>0)
    def synced_persp():
        j=[r for r in posts.get('journeys',{}).values() if r['payload'].get('perspectives')]
        return j and j[0]['payload']['perspectives'][0]['own']=='変化が怖いだけかもしれない'
    check('perspective log synced (AI options vs own words separated)', until(synced_persp))
    jr=[r for r in posts['journeys'].values() if r['payload'].get('perspectives')][0]['payload']['perspectives'][0]
    check('perspective sources distinguished', jr['options_source']=='ai_hypothesis' and jr['own_source']=='user_statement' and len(jr['selected'])==1)
    di=posts.get('discovery_items',{}).values()
    check('own words synced as user_statement', any(r['content']=='変化が怖いだけかもしれない' and r['source_type']=='user_statement' for r in di))
    check('picked option stays ai_hypothesis', any('時期の影響' in r['content'] and r['source_type']=='ai_hypothesis' for r in di))

    # ── 保存失敗 → 再試行 ──
    fail_rest[0]=True
    pg.click('nav button:text-is("Future")'); pg.fill('textarea[aria-label="望む未来"]','自分のペースで働ける未来')
    check('sync failure -> retry needed', until(lambda: '再試行が必要' in state()), state())
    check('text kept on failure', pg.input_value('textarea[aria-label="望む未来"]')=='自分のペースで働ける未来')
    fail_rest[0]=False
    pg.click('button:text-is("もう一度同期する")')
    check('manual retry -> synced', until(lambda: '同期済み' in state()), state())
    check('future synced after retry', until(lambda: any(r.get('content')=='自分のペースで働ける未来' for r in posts.get('future_visions',{}).values())))

    # ── 休止 → 再読込 → 再開 ──
    pg.click('button:text-is("いったん休む")'); pg.wait_for_selector('text=いまは休んでいます')
    pg.reload(); pg.wait_for_selector('text=いまは休んでいます')
    check('pause survives reload', True)
    pg.click('button:text-is("再開する")')
    check('resume returns to the same stage with text', pg.input_value('textarea[aria-label="望む未来"]')=='自分のペースで働ける未来')

    # ── 決めずに終える → 保管 → 再開 ──
    first_id=json.loads(pg.evaluate("localStorage.getItem('lunaria_mvp_draft_v1:current')"))['id']
    pg.click('button:text-is("決めずに終える")'); pg.click('button:text-is("終えて保管する")')
    pg.wait_for_selector('text=これまでの Journey(1)')
    cur=json.loads(pg.evaluate("localStorage.getItem('lunaria_mvp_draft_v1:current')"))
    check('ending starts a fresh journey', cur['id']!=first_id and cur['messages']==[])
    arch=json.loads(pg.evaluate("localStorage.getItem('lunaria_mvp_draft_v1:archive')"))
    check('ended journey kept in archive (not deleted)', arch[0]['id']==first_id and arch[0]['endReason']=='undecided' and len(arch[0]['messages'])>=2)
    check('ended journey synced as archived', until(lambda: posts['journeys'].get(first_id,{}).get('status')=='archived'))
    # 新しい Journey では初回の案内(Explore → Discovery の提案。強制しない)
    pg.fill('textarea[aria-label="あなたの言葉"]','引っ越しを考えている'); pg.click('button:text-is("送る")'); pg.wait_for_selector('text=AIの質問')
    check('first-time suggestion offered (not forced)', pg.locator('text=次に開けそうな画面').count()>0 and pg.locator('button:text-is("Discovery へ")').count()>0)
    pg.click('button:text-is("これまでの Journey(1)")'); pg.click('button:text-is("再開する")')
    arch2=json.loads(pg.evaluate("localStorage.getItem('lunaria_mvp_draft_v1:archive')"))
    check('switching keeps the other journey in the archive', len(arch2)==1 and arch2[0]['messages'][0]['content']=='引っ越しを考えている')
    pg.click('nav button:text-is("Explore")')
    check('reopen restores messages', pg.locator('text=転職するか迷っている。今の職場も嫌いではない').count()>0)
    check('reopened journey is active again', json.loads(pg.evaluate("localStorage.getItem('lunaria_mvp_draft_v1:current')"))['endedAt'] is None)

    # ── Journal 回帰: 今日 → 暦 → 今日 で互いの内容を消さない ──
    today=datetime.date.today().isoformat()
    pg.goto(BASE+'/')
    pg.get_by_role('navigation', name='本の章').get_by_role('link', name='Journal', exact=False).click()
    pg.wait_for_url(BASE+'/journal')
    pg.wait_for_selector('button')
    if pg.locator('textarea[placeholder="今日のことを、そのまま。"]').count()==0:
        pg.locator('button').first.click()  # 最初に景色(シーン)を選ぶ
    pg.wait_for_selector('textarea[placeholder="今日のことを、そのまま。"]')
    pg.fill('textarea[placeholder="今日のことを、そのまま。"]','少し疲れたけど穏やか')
    pg.click('button:text-is("place")')
    until(lambda: pg.evaluate(f"!!localStorage.getItem('lunaria_note_{today}')"))
    n1=json.loads(pg.evaluate(f"localStorage.getItem('lunaria_note_{today}')") or '{}')
    check('today: entry saved (even if analysis API fails)', n1.get('moodText')=='少し疲れたけど穏やか', n1)
    check('mobile today: no overflow', no_overflow())
    pg.goto(BASE+'/calendar'); pg.wait_for_selector('.cal-cell.is-today')
    pg.click('.cal-cell.is-today'); pg.fill('textarea[placeholder="どんな一日でしたか。ひとことでいい..."]','散歩した')
    pg.click('button:text-is("保存する")'); pg.wait_for_timeout(300)
    n2=json.loads(pg.evaluate(f"localStorage.getItem('lunaria_note_{today}')"))
    check('calendar save keeps today mood point', n2.get('kidzuki')=='散歩した' and n2.get('moodText')=='少し疲れたけど穏やか' and isinstance(n2.get('moodX'),(int,float)), n2)
    log=json.loads(pg.evaluate(f"localStorage.getItem('lunaria_journal_log_v1:{today}')") or '[]')
    check('journal change log appended', len(log)>=2 and log[-1]['source']=='calendar' and log[-1]['before']['moodText']=='少し疲れたけど穏やか', len(log))
    check('mobile calendar: no overflow', no_overflow())
    pg.goto(BASE+'/reflection'); pg.wait_for_timeout(800)
    check('reflection page loads', len(errs)==0, errs)

    # ── Journal を根拠に(本人がオンにしたときだけ) ──
    pg.goto(BASE+'/journey'); pg.click('nav button:text-is("Evolution")')
    pg.wait_for_selector('text=My Evolution')
    btn=pg.locator('button:text-is("記録から探してみる")')
    check('journal not used unless opted in', btn.is_disabled())
    pg.click('text=も根拠に使う')
    btn.click(); pg.wait_for_selector('text=根拠(Journal)')
    check('hypothesis cites journal evidence', pg.locator(f'text=Journal {today}').count()>0)
    check('hypothesis is labelled + editable/dismissible', pg.locator('text=AIの仮説').count()>0 and pg.locator('button:text-is("削除")').count()>0 and pg.locator('button:text-is("編集")').count()>0)
    check('journal-evidence insight synced without a plan', until(lambda: any(isinstance(r.get('source_reference'),list) and r['source_reference'] and r['source_reference'][0]['type']=='journal' for r in posts.get('insight_candidates',{}).values())))
    check('mobile evolution: no overflow', no_overflow())
    h=pg.evaluate("Math.min(...[...document.querySelectorAll('nav[aria-label=\"Journey の画面\"] button')].map(b=>b.getBoundingClientRect().height))")
    check('stage buttons >= 44px', h>=44, h)
    check('no page errors', len(errs)==0, errs)
    b.close()
print(('ALL PASS' if all(results) else 'SOME FAILED')+f' ({sum(results)}/{len(results)})')
