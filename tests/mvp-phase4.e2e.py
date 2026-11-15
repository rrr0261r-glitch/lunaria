# Phase 4 E2E: My Compass / タスク状態 / 振り返り日 / 条件変更による再調整。AIモック + Supabase通信は横取り。
from playwright.sync_api import sync_playwright
import os, json, time, uuid, datetime
B=os.environ.get('BASE','http://localhost:3112')+'/journey'
posts={}
def handler(route, req):
    u=req.url
    if '/rest/v1/' in u and req.method=='POST':
        t=u.split('/rest/v1/')[1].split('?')[0]
        body=json.loads(req.post_data or '[]'); rows=body if isinstance(body,list) else [body]
        out=[]
        for r in rows:
            r=dict(r); r.setdefault('id',str(uuid.uuid4())); posts.setdefault(t,{})[r.get('idempotency_key')]=r; out.append(r)
        route.fulfill(json=out[0] if 'vnd.pgrst.object' in req.headers.get('accept','') else out); return
    route.fulfill(json=[])
jst=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).date()
D=lambda n:(jst+datetime.timedelta(days=n)).isoformat()
ms=[{'id':'ms1','title':'土台を整える','due':D(30),'obstacle':'時間','countermeasure':'枠','alternative':'短く'},{'id':'ms2','title':'小さく試す','due':D(75),'obstacle':'迷い','countermeasure':'実験','alternative':'相談'}]
tk=lambda i,m,title,due,pr:{'id':i,'milestoneId':m,'title':title,'due':due,'priority':pr,'minutes':30,'source':'ai'}   # state なし(Phase 3 までの形式)
tasks=[tk('t1','ms1','最初の一歩: 現状を書き出す',D(3),1),tk('t2','ms1','週の作業枠を決める',D(7),1),tk('t3','ms1','情報を集める',D(20),2),tk('t4','ms2','小さな実験をする',D(50),2),tk('t5','ms2','結果を振り返る',D(70),3)]
route={'id':'r1','title':'段階的に進める','policy':'積み上げる','milestones':['a','b'],'period':'半年','burden':'週数時間','obstacles':['x'],'countermeasures':['y'],'alternatives':['z'],'unverified':[],'source':'ai','archived':False}
draft={'id':'j_c','createdAt':'2026-11-14T00:00:00Z','updatedAt':'2026-11-14T00:00:00Z','stage':'plan','theme':None,
 'messages':[{'id':'m1','role':'user','content':'NYで事業を立ち上げたい','at':'2026-11-14T00:00:00Z'}],'ready':True,
 'discovery':[],'discoveryGenerated':True,'future':{'text':'NYと東京を行き来して事業をしている','turns':[],'status':'confirmed'},
 'strategy':{'routes':[route],'selectedId':'r1','reason':'','generated':True},
 'plan':{'goal':'NYで事業を始める','deadline':D(90),'level':'steady','weeklyHours':3,'milestones':ms,'tasks':tasks,'firstTaskId':'t1','status':'confirmed','generated':True,'revisions':[],'trimmed':0}}  # compass なし(古い形式)
sess={'access_token':'a.b.c','token_type':'bearer','expires_in':3600,'expires_at':int(time.time())+3600,'refresh_token':'r','user':{'id':'u1','is_anonymous':True}}
with sync_playwright() as p:
    b=p.chromium.launch(**({'executable_path':os.environ['PW_CHROME']} if os.environ.get('PW_CHROME') else {}),args=['--no-sandbox'])
    pg=b.new_page(viewport={'width':390,'height':800}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.route('http://x.test/**',handler)
    pg.add_init_script("if(!localStorage.getItem('seeded')){localStorage.setItem('seeded','1');localStorage.setItem('sb-x-auth-token',%s);localStorage.setItem('lunaria_mvp_draft_v1:current',%s)}" % (json.dumps(json.dumps(sess)), json.dumps(json.dumps(draft))))
    def until(f,sec=20):
        end=time.time()+sec
        while time.time()<end:
            try:
                if f(): return True
            except Exception: pass
            pg.wait_for_timeout(200)
        return False
    pg.goto(B); pg.wait_for_selector('button:text-is("My Compassへ")'); print('old draft (no compass/state) loads ok')
    pg.click('button:text-is("My Compassへ")'); pg.wait_for_selector('h1:text-is("My Compass")')
    print('vision shown large:', pg.locator('[aria-label="確定した未来像"]').inner_text()=='NYと東京を行き来して事業をしている')
    body=pg.inner_text('body'); print('goal/deadline/route/level:', all(x in body for x in ['NYで事業を始める',D(90),'段階的に進める','着実に進みたい','週3時間']))
    print('reflection default = suggestion (steady 7d vs first task+1):', pg.input_value('input[aria-label="次回の振り返り日"]')==D(4))
    card=pg.locator('div:has(> strong:text-is("いま優先したいこと"))')
    print('priority list shows at most 3 (5 open tasks):', card.locator('button[aria-label$="を完了にする"]').count()==3)
    pg.click('button[aria-label="最初の一歩: 現状を書き出すを完了にする"] >> nth=0'); pg.wait_for_timeout(300)
    print('done task leaves priority list; next appears:', pg.get_by_text('情報を集める').count()>=2)
    pg.locator('button[aria-label="週の作業枠を決めるを進行中にする"]').first.click()
    until(lambda: posts.get('action_tasks') and posts['action_tasks']['t1']['payload'].get('state')=='done')
    t1=posts['action_tasks']['t1']['payload']; t2=posts['action_tasks']['t2']['payload']
    print('state synced:', t1['state'], bool(t1['done_at']), '|', t2['state'], t2['done_at'])
    # 振り返り日を変更 → 提案に戻す
    pg.fill('input[aria-label="次回の振り返り日"]',D(10)); until(lambda: posts['journeys']['j_c']['next_reflection_on']==D(10)); print('reflection date edited & synced')
    pg.click('button:text-is("提案に戻す")'); print('back to suggestion:', pg.input_value('input[aria-label="次回の振り返り日"]')==D(4))
    # 変更なしなら調整ボタンは無効
    print('adjust disabled w/o change:', pg.locator('button:text-is("この条件で計画を調整する")').is_disabled())
    pg.click('button:text-is("本格的に挑戦したい")'); pg.fill('input[aria-label="週の時間(調整)"]','6')
    pg.click('button:text-is("この条件で計画を調整する")'); pg.wait_for_selector('h1:text-is("行動計画")')
    print('regenerated -> plan stage, needs reconfirm:', pg.locator('button:text-is("この計画で確定する")').count()==1, '| level:', pg.locator('button[aria-pressed=true]:text-is("本格的に挑戦したい")').count()==1)
    until(lambda: len(posts.get('plan_revisions',{}))>=1); rv=list(posts['plan_revisions'].values())[0]
    print('previous plan kept as revision:', len(posts['plan_revisions']), '| snapshot has old level:', rv['payload']['snapshot']['level']=='steady')
    pg.click('button:text-is("この計画で確定する")'); pg.click('button:text-is("My Compassへ")'); pg.wait_for_selector('h1:text-is("My Compass")')
    print('new tasks reset to 未着手:', pg.locator('button[aria-pressed=true]:text-is("未着手")').count()>=1)
    print('level shown:', '本格的に挑戦したい' in pg.inner_text('body'))
    pg.click('button:text-is("行動計画を編集する")'); pg.wait_for_selector('button:text-is("この計画で確定する")'); print('edit plan from compass ok')
    pg.click('button:text-is("この計画で確定する")'); pg.click('button:text-is("My Compassへ")'); pg.reload(); pg.wait_for_selector('h1:text-is("My Compass")'); print('restore after reload ok')
    print('reflect button enabled (Phase 5):', pg.locator('button:has-text("振り返りへ")').is_enabled())
    print('pageerrors', errs); b.close()
