# Phase 3 E2E: Strategy / Action Plan。AIはモック(MVP_MOCK=1)、Supabaseは通信を横取りして検証。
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
deadline=(jst+datetime.timedelta(days=90)).isoformat()
# Phase 2 までの古い形式の下書き(strategy/plan なし)から始める → 読み込みで壊れないこと
old={'id':'j_old','createdAt':'2026-11-14T00:00:00Z','updatedAt':'2026-11-14T00:00:00Z','stage':'strategy','theme':None,
 'messages':[{'id':'m1','role':'user','content':'NYで事業を立ち上げたい','at':'2026-11-14T00:00:00Z'}],'ready':True,
 'discovery':[{'id':'d1','kind':'wish','text':'NYで事業','origin':'statement','source':'user_statement','quote':'NYで事業','messageId':'m1','status':'confirmed','edited':False}],
 'discoveryGenerated':True,'future':{'text':'NYと東京を行き来して事業をしている','turns':[],'status':'confirmed'}}
sess={'access_token':'a.b.c','token_type':'bearer','expires_in':3600,'expires_at':int(time.time())+3600,'refresh_token':'r','user':{'id':'u1','is_anonymous':True}}
with sync_playwright() as p:
    b=p.chromium.launch(**({'executable_path':os.environ['PW_CHROME']} if os.environ.get('PW_CHROME') else {}),args=['--no-sandbox'])
    pg=b.new_page(viewport={'width':390,'height':800}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.route('http://x.test/**',handler)
    pg.add_init_script("if(!localStorage.getItem('seeded')){localStorage.setItem('seeded','1');localStorage.setItem('sb-x-auth-token',%s);localStorage.setItem('lunaria_mvp_draft_v1:current',%s)}" % (json.dumps(json.dumps(sess)), json.dumps(json.dumps(old))))
    def until(f,sec=20):
        end=time.time()+sec
        while time.time()<end:
            try:
                if f(): return True
            except Exception: pass
            pg.wait_for_timeout(200)
        return False
    pg.goto(B); pg.wait_for_selector('text=実現ルート'); print('old draft loads ok')
    pg.click('text=ルートを提案してもらう'); pg.wait_for_selector('text=段階的に進める')
    n=pg.locator('button:text-is("このルートにする")').count(); print('3 routes:', n==3, '| same fields:', pg.locator('div.small:text-is("方針")').count() if False else pg.get_by_text('費用・時間の負担',exact=True).count()==3, '| unverified badge:', pg.get_by_text('未確認',exact=True).count()>=3)
    first_titles=pg.locator('strong').all_inner_texts()
    pg.click('text=別の案を出してもらう'); pg.wait_for_timeout(600)
    print('re-propose keeps 3 live routes:', pg.locator('button:text-is("このルートにする")').count()==3)
    pg.locator('button:text-is("編集")').first.click(); pg.fill('input[aria-label="ルート名"]','自分で直したルート'); pg.click('button:text-is("保存")')
    print('edited badge:', pg.get_by_text('あなたが編集').count()>=1)
    pg.click('text=自分で作る'); pg.fill('input[aria-label="ルート名"]','自作ルート'); pg.fill('textarea[aria-label="方針"]','自分で考えた方針'); pg.click('button:text-is("保存")')
    print('user-created route shown:', pg.get_by_text('あなたが作成').count()>=1)
    pg.locator('button:text-is("このルートにする")').nth(1).click(); pg.fill('textarea[aria-label="選んだ理由"]','しっくりきたから')
    pg.click('button:text-is("行動計画へ")'); pg.wait_for_selector('text=行動計画')
    print('generate disabled until inputs filled:', pg.locator('button:text-is("行動計画を作る")').is_disabled())
    pg.fill('textarea[aria-label="目標"]','NYで事業を始める'); pg.fill('input[aria-label="期限"]',deadline)
    pg.click('button:text-is("自分のペースで")'); pg.fill('input[aria-label="週の時間"]','2')
    pg.click('button:text-is("行動計画を作る")'); pg.wait_for_selector('input[aria-label="タスク名"]')
    tasks1=pg.locator('input[aria-label="タスク名"]').count(); print('plan generated; tasks:', tasks1, '| first action preselected:', pg.get_by_text('最初の一歩',exact=True).count()>=1)
    # 量の調整: 週0.5時間・自分のペース → タスクが減る
    pg.fill('input[aria-label="週の時間"]','0.5'); pg.click('button:text-is("条件を変えて計画を作り直す")'); pg.wait_for_selector('text=減らしました')
    tasks2=pg.locator('input[aria-label="タスク名"]').count(); print('fewer tasks with less time:', tasks2, '<', tasks1, tasks2<tasks1, '| first action kept:', pg.get_by_text('最初の一歩',exact=True).count()>=1)
    print('history note:', pg.get_by_text('いま 1 件').count()>0)
    pg.fill('input[aria-label="週の時間"]','10'); pg.click('button:text-is("条件を変えて計画を作り直す")'); pg.wait_for_timeout(800)
    print('more time -> tasks:', pg.locator('input[aria-label="タスク名"]').count())
    # 編集・追加・削除・並べ替え
    pg.locator('input[aria-label="タスク名"]').first.fill('自分で直したタスク')
    pg.locator('button[aria-label="下へ"]').first.click(); pg.wait_for_timeout(200)
    print('reorder -> first title changed:', pg.locator('input[aria-label="タスク名"]').first.input_value()!='自分で直したタスク')
    cnt=pg.locator('input[aria-label="タスク名"]').count()
    pg.locator('button:text-is("タスクを足す")').first.click(); print('add:', pg.locator('input[aria-label="タスク名"]').count()==cnt+1)
    pg.locator('button:text-is("削除")').last.click(); print('delete:', pg.locator('input[aria-label="タスク名"]').count()==cnt)
    # 最初の一歩が無いと確定できない
    pg.locator('input[type=radio]:checked').evaluate("e=>e.checked=false")
    pg.locator('input[type=radio]').nth(1).check(); pg.click('button:text-is("この計画で確定する")'); pg.wait_for_selector('text=行動計画を確定しました')
    until(lambda: posts.get('action_plans') and list(posts['action_plans'].values())[0]['status']=='confirmed' and len(posts.get('plan_revisions',{}))>=2)
    pl=list(posts['action_plans'].values())[0]; print('plan synced status:', pl['status'])
    print('revisions kept:', len(posts['plan_revisions']))
    print('first-action flagged once:', sum(1 for t in posts['action_tasks'].values() if t['is_first_action'])==1)
    rs=list(posts['strategy_routes'].values()); print('routes by status:', sorted(r['status'] for r in rs))
    print('exactly one chosen route:', sum(r['status']=='confirmed' for r in rs)==1, '| AI routes stay hypothesis:', all(r['source_type']=='ai_hypothesis' for r in rs if r['payload']['source']=='ai'))
    print('no probability text:', not any('%' in json.dumps(r['payload'],ensure_ascii=False) for r in rs))
    pg.reload(); pg.wait_for_selector('text=行動計画を確定しました'); print('restore after reload ok')
    print('pageerrors', errs); b.close()
