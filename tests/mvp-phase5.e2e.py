# Phase 5 E2E: Reflection / My Evolution / 循環。AIモック + Supabase通信は横取り。
from playwright.sync_api import sync_playwright
import os, json, time, uuid, datetime, copy
B=os.environ.get('BASE','http://localhost:3112')+'/journey'
jst=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).date()
D=lambda n:(jst+datetime.timedelta(days=n)).isoformat()
ms=[{'id':'ms1','title':'土台を整える','due':D(30),'obstacle':'時間','countermeasure':'枠','alternative':'短く'}]
tk=lambda i,title,due,pr:{'id':i,'milestoneId':'ms1','title':title,'due':due,'priority':pr,'minutes':30,'source':'ai'}
route={'id':'r1','title':'段階的に進める','policy':'積み上げる','milestones':['a','b'],'period':'半年','burden':'週数時間','obstacles':['x'],'countermeasures':['y'],'alternatives':['z'],'unverified':[],'source':'ai','archived':False}
def mk(stage):
    return {'id':'j_r','createdAt':'2026-11-14T00:00:00Z','updatedAt':'2026-11-14T00:00:00Z','stage':stage,'theme':None,
 'messages':[{'id':'m1','role':'user','content':'NYで事業を立ち上げたい','at':'2026-11-14T00:00:00Z'}],'ready':True,'discovery':[],'discoveryGenerated':True,
 'future':{'text':'NYと東京を行き来して事業をしている','turns':[],'status':'confirmed'},
 'strategy':{'routes':[route],'selectedId':'r1','reason':'','generated':True},
 'plan':{'goal':'NYで事業を始める','deadline':D(90),'level':'steady','weeklyHours':3,'milestones':ms,'tasks':[tk('t1','現状を書き出す',D(3),1),tk('t2','週の作業枠を決める',D(7),1),tk('t3','情報を集める',D(20),2)],'firstTaskId':'t1','status':'confirmed','generated':True,'revisions':[],'trimmed':0}}
sess={'access_token':'a.b.c','token_type':'bearer','expires_in':3600,'expires_at':int(time.time())+3600,'refresh_token':'r','user':{'id':'u1','is_anonymous':True}}
def run(p, draft, fn):
    posts={}
    def handler(route_, req):
        u=req.url
        if '/rest/v1/' in u and req.method=='POST':
            t=u.split('/rest/v1/')[1].split('?')[0]
            body=json.loads(req.post_data or '[]'); rows=body if isinstance(body,list) else [body]; out=[]
            for r in rows:
                r=dict(r); r.setdefault('id',str(uuid.uuid4())); posts.setdefault(t,{})[r.get('idempotency_key')]=r; out.append(r)
            route_.fulfill(json=out[0] if 'vnd.pgrst.object' in req.headers.get('accept','') else out); return
        route_.fulfill(json=[])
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
    pg.goto(B); fn(pg,posts,until); print('pageerrors', errs); b.close()

def main_flow(pg,posts,until):
    pg.wait_for_selector('button:text-is("振り返りへ")'); pg.click('button:text-is("振り返りへ")'); pg.wait_for_selector('h1:text-is("振り返り")')
    print('save disabled until task+status chosen:', pg.locator('button:text-is("記録して終える")').count()==0)
    # 1) 最小の記録(状況だけ)で終了できる
    pg.locator('input[name=rtask]').nth(0).check(); pg.click('button:text-is("完了")'); pg.click('button:text-is("記録して終える")')
    pg.wait_for_selector('text=記録しました'); print('minimal reflection saved (status only)')
    # 2) 未着手 + 追加対話(理由は問い詰めない)
    pg.locator('input[name=rtask]').nth(1).check(); pg.click('button:text-is("未着手")'); pg.fill('textarea[aria-label="新しい発見(任意)"]','朝は難しそう'); pg.click('button:text-is("記録して終える")')
    pg.click('button:text-is("AIともう少し話す(任意)")'); pg.wait_for_selector('[aria-label="追加の質問への答え"]')
    qtxt=pg.locator('[aria-label="追加の質問への答え"]').locator('xpath=preceding-sibling::div[1]').inner_text(); print('followup for not_started has no 理由/なぜ:', not any(w in qtxt for w in ['なぜ','どうして','理由']), '|', qtxt)
    pg.fill('[aria-label="追加の質問への答え"]','短い時間なら'); pg.click('button:text-is("答える")')
    print('next reflection date proposed:', pg.input_value('input[aria-label="次回の振り返り日"]')!='')
    until(lambda: len(posts.get('reflections',{}))==2 and any(r['payload']['followups'] and r['payload']['followups'][0]['answer'] for r in posts['reflections'].values()))
    ex=sorted(r['execution'] for r in posts['reflections'].values()); print('reflections synced:', ex)
    until(lambda: posts['action_tasks']['t1']['payload']['state']=='done'); print('done reflection -> task state done (synced):', posts['action_tasks']['t1']['payload']['state'], '| not_started keeps todo:', posts['action_tasks']['t2']['payload']['state']=='todo')
    # 3) Evolution
    pg.click('button:text-is("My Evolutionへ")'); pg.wait_for_selector('h1:text-is("My Evolution")')
    import re
    dates=re.findall(r'\d{4}-\d{2}-\d{2}', pg.locator('div:has(> strong:text-is("行動の履歴"))').inner_text()); print('timeline chronological:', len(dates)>=3 and dates==sorted(dates), dates)
    print('confirmed section empty before approval:', pg.get_by_text('あなたが承認したものだけが、ここに並びます').count()==1)
    pg.click('button:text-is("記録から探してみる")'); pg.wait_for_selector('text=AIの仮説'); print('hypothesis has evidence:', pg.get_by_text('根拠:').count()>=1)
    print('still not confirmed (no auto-confirm):', pg.get_by_text('あなたが承認したものだけが、ここに並びます').count()==1)
    pg.click('button:text-is("承認")'); pg.wait_for_selector('text=変化の仮説'); print('approved -> in confirmed section:', pg.get_by_text('あなたが承認したものだけが、ここに並びます').count()==0)
    pg.click('button:text-is("もう一度探す")'); pg.wait_for_selector('button:text-is("保留")'); pg.click('button:text-is("保留")'); pg.wait_for_timeout(200)
    until(lambda: any(v['status']=='confirmed' for v in posts.get('confirmed_insights',{}).values()))
    ci=list(posts['confirmed_insights'].values()); cd=list(posts['insight_candidates'].values())
    print('confirmed_insights rows:', [c['status'] for c in ci], '| candidates:', sorted(c['status'] for c in cd), '| AI stays hypothesis:', all(c['source_type']=='ai_hypothesis' for c in cd))
    rid={r['id'] for r in posts['reflections'].values()}; print('evidence points to saved reflection:', any(any(e['id'] in rid for e in c['source_reference']) for c in cd))
    # 4) 目標の意味から見直す
    pg.click('button:text-is("目標の意味から見直す")'); pg.wait_for_selector('text=望む未来')
    print('back at Future, editable, text kept:', pg.locator('textarea[aria-label="望む未来"]').is_enabled() and pg.input_value('textarea[aria-label="望む未来"]')=='NYと東京を行き来して事業をしている')
    until(lambda: any(v['payload'].get('kind')=='goal_review' for v in posts.get('plan_revisions',{}).values()))
    gr=[v for v in posts['plan_revisions'].values() if v['payload'].get('kind')=='goal_review']; print('goal_review snapshot kept:', len(gr)==1 and len(gr[0]['payload']['snapshot']['plan']['tasks'])==3)
    print('reflections & plan not erased:', len(posts['reflections'])==2 and len(posts['action_tasks'])==3)
    pg.reload(); pg.wait_for_selector('text=望む未来'); print('restore after reload ok')

def no_change_flow(pg,posts,until):
    pg.wait_for_selector('h1:text-is("My Evolution")')
    pg.click('button:text-is("記録から探してみる")'); pg.wait_for_selector('text=変化と言える記録は見つかっていません')
    print('no change -> no fabricated hypothesis:', pg.get_by_text('AIの仮説').count()==0)
    print('continue returns to Action Plan:', (pg.click('button:text-is("今の計画を継続する")'), pg.wait_for_selector('h1:text-is("Action Plan")'))[1] is not None)

with sync_playwright() as p:
    run(p, mk('compass'), main_flow)
    d2=mk('evolution'); d2['reflections']=[{'id':'rf0','taskId':'t2','execution':'not_started','did':'','result':'','feeling':'','discovery':'','at':'2026-11-14T01:00:00Z','followups':[]}]
    run(p, d2, no_change_flow)
