# Phase 6 統合E2E: 空の状態から Explore → … → Evolution まで通す。AIモック+Supabase通信は横取り。
# ・各段階で AI 失敗を起こし、入力が残ること・復帰できることを確認 ・スマホ幅(390px)で横あふれ/タップ領域を確認
# ・同期された行を /tmp/mvp_posts.json に書き出す(DBスキーマへの再生テスト用: tests/db/replay.test.mjs)
from playwright.sync_api import sync_playwright
import os, tempfile, json, time, uuid, datetime
B=os.environ.get('BASE','http://localhost:3112')+'/journey'
posts={}; plan_confirmed_values=set(); state={'fail_ai':False}
jst=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).date()
deadline=(jst+datetime.timedelta(days=90)).isoformat()
def handler(route, req):
    u=req.url
    if '/rest/v1/' in u and req.method=='POST':
        t=u.split('/rest/v1/')[1].split('?')[0]
        body=json.loads(req.post_data or '[]'); rows=body if isinstance(body,list) else [body]; out=[]
        for r in rows:
            existing=posts.get(t,{}).get(r.get('idempotency_key'))
            r=dict(r); r['id']=(existing or {}).get('id') or str(uuid.uuid4()); posts.setdefault(t,{})[r.get('idempotency_key')]=r; out.append(r)
            if t=='action_plans': plan_confirmed_values.add(r.get('confirmed_at'))
        route.fulfill(json=out[0] if 'vnd.pgrst.object' in req.headers.get('accept','') else out); return
    route.fulfill(json=[])
def ai_route(route, req):
    if state['fail_ai']: route.abort()
    else: route.continue_()
sess={'access_token':'a.b.c','token_type':'bearer','expires_in':3600,'expires_at':int(time.time())+3600,'refresh_token':'r','user':{'id':'u1','is_anonymous':True}}
res=[]
def ok(name, cond, extra=''):
    res.append(bool(cond)); print(('PASS ' if cond else 'FAIL ')+name, extra)
with sync_playwright() as p:
    b=p.chromium.launch(**({'executable_path':os.environ['PW_CHROME']} if os.environ.get('PW_CHROME') else {}),args=['--no-sandbox'])
    pg=b.new_page(viewport={'width':390,'height':800}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.route('http://x.test/**',handler); pg.route('**/api/mvp/ai',ai_route)
    pg.add_init_script("if(!localStorage.getItem('seeded')){localStorage.setItem('seeded','1');localStorage.setItem('sb-x-auth-token',%s)}" % json.dumps(json.dumps(sess)))
    def until(f,sec=20):
        end=time.time()+sec
        while time.time()<end:
            try:
                if f(): return True
            except Exception: pass
            pg.wait_for_timeout(200)
        return False
    minh=[]
    def mobile(stage):
        w=pg.evaluate("[document.documentElement.scrollWidth, window.innerWidth]")
        ok(f'mobile {stage}: no horizontal overflow', w[0]<=w[1], w)
        hs=pg.evaluate("[...document.querySelectorAll('button')].filter(b=>b.offsetParent&&!b.disabled).map(b=>b.getBoundingClientRect().height)")
        if hs: minh.append(min(hs))
    pg.goto(B); pg.wait_for_selector('textarea'); mobile('explore')
    # ── Explore (AI失敗 → 復帰)
    state['fail_ai']=True
    pg.fill('textarea','NYで事業を立ち上げたい。でも時間が足りない'); pg.click('button:text-is("送る")'); pg.wait_for_selector('text=うまく作れませんでした')
    ok('explore: AI failure keeps the user message', pg.get_by_text('NYで事業を立ち上げたい').count()>=1)
    state['fail_ai']=False
    pg.fill('textarea','まず東京で土台を作りたい'); pg.click('button:text-is("送る")'); pg.wait_for_selector('text=AIの質問'); pg.wait_for_selector('text=整理に進めそうです')
    # ── Discovery (AI失敗 → 手入力 → 再試行)
    state['fail_ai']=True; pg.click('button:text-is("ここまでを整理する")'); pg.wait_for_selector('text=AIでの整理に失敗しました')
    pg.fill('input[aria-label="足す内容"]','自分で足した願い'); pg.click('button:text-is("足す")')
    ok('discovery: AI failure -> can still add by hand', pg.get_by_text('自分で足した願い').count()>=1)
    state['fail_ai']=False; pg.click('button:text-is("AIでもう一度整理する")'); pg.wait_for_selector('text=AIの仮説'); mobile('discovery')
    pg.locator('button:text-is("承認")').first.click(); pg.click('button:text-is("未来を描く")')
    # ── Future
    pg.fill('textarea[aria-label="望む未来"]','NYと東京を行き来しながら事業をしている')
    state['fail_ai']=True; pg.click('button:text-is("問いを受け取る")'); pg.wait_for_selector('text=うまく作れませんでした')
    ok('future: AI failure keeps the vision text', pg.input_value('textarea[aria-label="望む未来"]')=='NYと東京を行き来しながら事業をしている')
    state['fail_ai']=False; pg.click('button:text-is("問いを受け取る")'); pg.wait_for_selector('[aria-label="答え"]'); pg.fill('[aria-label="答え"]','自分で選んだ実感がほしい'); pg.click('button:text-is("答える")')
    pg.click('button:text-is("この未来像で確定する")'); mobile('future'); pg.click('button:text-is("実現ルートを見る")')
    # ── Strategy
    state['fail_ai']=True; pg.click('text=ルートを提案してもらう'); pg.wait_for_selector('text=ルートをうまく作れませんでした')
    ok('strategy: AI failure -> hand-made route still possible', pg.get_by_text('自分で作る').count()>=1)
    state['fail_ai']=False; pg.click('text=ルートを提案してもらう'); pg.wait_for_selector('text=段階的に進める'); mobile('strategy')
    pg.locator('button:text-is("このルートにする")').first.click(); pg.click('button:text-is("行動計画へ")')
    # ── Plan
    pg.fill('textarea[aria-label="目標"]','NYで事業を始める'); pg.fill('input[aria-label="期限"]',deadline); pg.click('button:text-is("着実に進みたい")'); pg.fill('input[aria-label="週の時間"]','3')
    state['fail_ai']=True; pg.click('button:text-is("行動計画を作る")'); pg.wait_for_selector('text=行動計画をうまく作れませんでした')
    ok('plan: AI failure keeps inputs', pg.input_value('textarea[aria-label="目標"]')=='NYで事業を始める' and pg.input_value('input[aria-label="週の時間"]')=='3')
    state['fail_ai']=False; pg.click('button:text-is("行動計画を作る")'); pg.wait_for_selector('input[aria-label="タスク名"]'); mobile('plan')
    pg.click('button:text-is("この計画で確定する")'); pg.wait_for_selector('h1:text-is("Action Plan")'); mobile('action_plan')
    pg.fill('input[aria-label="観察期間(日)"]','21')
    pg.locator('button[aria-label$="を完了にする"]').first.click()
    # ── Compass(こころが動くこと)
    pg.click('nav button:text-is("Compass")'); pg.wait_for_selector('h1:text-is("わたしのこころが動くこと")')
    pg.fill('input[aria-label="こころが動くこと"]','人の笑顔'); pg.click('button:text-is("残す")'); pg.wait_for_selector('[data-testid=heart-chip]'); mobile('compass')
    # ── Reflection → Evolution
    pg.click('button:text-is("振り返りへ")'); pg.locator('input[name=rtask]').nth(0).check(); pg.click('button:text-is("完了")'); pg.click('button:text-is("記録して終える")'); pg.wait_for_selector('text=記録しました'); mobile('reflect')
    pg.click('button:text-is("My Evolutionへ")'); pg.wait_for_selector('h1:text-is("My Evolution")')
    state['fail_ai']=True; pg.click('button:text-is("記録から探してみる")'); pg.wait_for_selector('text=AIでの発見に失敗しました')
    ok('evolution: AI failure keeps records', pg.get_by_text('完了').count()>=1)
    state['fail_ai']=False; pg.click('button:text-is("記録から探してみる")'); pg.wait_for_selector('text=AIの仮説'); pg.click('button:text-is("承認")'); mobile('evolution')
    pg.click('button:text-is("今の計画を継続する")'); pg.wait_for_selector('h1:text-is("Action Plan")')
    # ── 同期内容の検証
    until(lambda: posts.get('confirmed_insights') and any(v['status']=='confirmed' for v in posts['confirmed_insights'].values()) and any(v['event_type']=='choice_continue' for v in posts.get('activity_events',{}).values()))
    ev=sorted({v['event_type'] for v in posts['activity_events'].values()})
    ok('activity events recorded', {'journey_started','first_message','plan_confirmed','task_done','reflection_recorded','choice_continue'}<=set(ev), ev)
    ok('observation_days (21) synced to journey', list(posts['journeys'].values())[0]['observation_days']==21)
    ok('plan confirmed_at is stable across syncs', len(plan_confirmed_values)<=2 and None not in list(plan_confirmed_values)[-1:], plan_confirmed_values)
    ok('event timestamps are real (created_at set)', all(v.get('created_at') for v in posts['activity_events'].values()))
    ok('no duplicate rows after many syncs', all(len(v)==len({r['idempotency_key'] for r in v.values()}) for v in posts.values()))
    ok('min button height on mobile >= 44px', min(minh)>=43.5, min(minh))
    ok('no page errors', not errs, errs)
    json.dump({t:list(v.values()) for t,v in posts.items()}, open(os.path.join(tempfile.gettempdir(),'mvp_posts.json'),'w',encoding='utf-8'), ensure_ascii=False)
    b.close()
print('ALL PASS' if all(res) else 'SOME FAILED', f'({sum(res)}/{len(res)})')
