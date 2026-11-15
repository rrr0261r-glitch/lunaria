# Phase 2 E2E: AIはモック(MVP_MOCK=1)、Supabaseは通信を横取りして中身を検証する(実DBは使わない)
from playwright.sync_api import sync_playwright
import os, json, time, uuid
B=os.environ.get('BASE','http://localhost:3112')+'/journey'
posts={}   # table -> list of upserted rows
fail_rest=False
def handler(route, req):
    u=req.url
    if '/auth/v1/signup' in u:
        route.fulfill(json={'access_token':'a.b.c','token_type':'bearer','expires_in':3600,'expires_at':int(time.time())+3600,'refresh_token':'r','user':{'id':'u1','is_anonymous':True}}); return
    if '/rest/v1/' in u and req.method=='POST':
        if fail_rest: route.fulfill(status=500,json={'message':'boom'}); return
        t=u.split('/rest/v1/')[1].split('?')[0]
        body=json.loads(req.post_data or '[]'); rows=body if isinstance(body,list) else [body]
        out=[]
        for r in rows:
            r=dict(r); r.setdefault('id',str(uuid.uuid4())); posts.setdefault(t,{})[r.get('idempotency_key')]=r; out.append(r)
        hdr=req.headers.get('accept','')
        route.fulfill(json=out[0] if 'vnd.pgrst.object' in hdr else out); return
    route.fulfill(json=[])
with sync_playwright() as p:
    b=p.chromium.launch(**({'executable_path':os.environ['PW_CHROME']} if os.environ.get('PW_CHROME') else {}),args=['--no-sandbox'])
    pg=b.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.route('http://x.test/**',handler)
    sess={'access_token':'a.b.c','token_type':'bearer','expires_in':3600,'expires_at':int(time.time())+3600,'refresh_token':'r','user':{'id':'u1','is_anonymous':True}}
    pg.add_init_script("localStorage.getItem('sb-x-auth-token')||localStorage.setItem('sb-x-auth-token',%s)" % json.dumps(json.dumps(sess)))
    pg.goto(B); pg.wait_for_selector('textarea')
    pg.click('button:text-is("仕事・キャリア")')
    pg.fill('textarea','NYで事業を立ち上げたい。でも時間が足りない'); pg.click('button:text-is("送る")')
    pg.wait_for_selector('text=AIの質問'); print('explore q1 ok (intent shown:', pg.locator('text=確かめたい').count()>0,')')
    pg.fill('textarea','まず東京で土台を作りたい'); pg.click('button:text-is("送る")'); pg.wait_for_selector('text=整理に進めそうです'); print('ready hint ok')
    pg.click('button:text-is("ここまでを整理する")'); pg.wait_for_selector('text=言葉を、分けてみました'); pg.wait_for_selector('text=AIの仮説')
    print('discovery ok; badges:', pg.locator('text=AIの要約').count(), pg.locator('text=AIの仮説').count(), pg.locator('text=あなたの発言').count())
    # approve first, hold second, edit third, delete 4th
    pg.locator('button:text-is("承認")').nth(0).click(); pg.locator('button:text-is("保留")').nth(1).click()
    pg.locator('button:text-is("編集")').nth(2).click(); pg.fill('input[aria-label="編集"]','自分で直した迷い'); pg.click('button:text-is("保存")')
    pg.locator('button:text-is("削除")').nth(3).click()
    pg.fill('input[aria-label="足す内容"]','自分で足した願い'); pg.click('button:text-is("足す")')
    pg.reload(); pg.wait_for_selector('text=言葉を、分けてみました'); print('restore after reload ok')
    def until(f,sec=15):
        end=time.time()+sec
        while time.time()<end:
            try:
                if f(): return True
            except Exception: pass
            pg.wait_for_timeout(200)
        return False
    until(lambda: len(posts.get('discovery_items',{}))>=6)
    st={k:v['status'] for k,v in posts.get('discovery_items',{}).items()}
    print('discovery statuses synced:', sorted(st.values()))
    print('tables synced:', sorted(posts.keys()))
    srcs=sorted({r['source_type'] for r in posts['discovery_items'].values()}); print('source types:', srcs)
    print('hypothesis never confirmed:', all(not(r['source_type']=='ai_hypothesis' and r['status']=='confirmed') for r in posts['discovery_items'].values()))
    n1=len(posts['conversation_messages']); 
    pg.click('button:text-is("未来を描く")'); pg.fill('textarea[aria-label="望む未来"]','NYと東京を行き来しながら事業をしている'); 
    pg.click('button:text-is("問いを受け取る")'); pg.wait_for_selector('[aria-label="答え"]')
    pg.fill('[aria-label="答え"]','自分で選んだ実感がほしい'); pg.click('button:text-is("答える")')
    pg.click('button:text-is("この未来像で確定する")'); pg.wait_for_selector('text=未来像を確定しました'); until(lambda: posts.get('future_visions') and list(posts['future_visions'].values())[0]['status']=='confirmed')
    fv=list(posts['future_visions'].values())[0]; print('future status:', fv['status'], '| turns saved:', len(fv['payload']['turns']))
    print('no duplicate rows (messages):', n1==len(posts['conversation_messages']), n1)
    # cloud failure keeps input
    fail_rest=True
    b.close() if False else None
    pg.click('button:text-is("あとから直す")'); pg.fill('textarea[aria-label="望む未来"]','失敗しても残る未来像'); pg.wait_for_selector('text=クラウドへの保存に失敗',timeout=15000)
    print('cloud fail banner:', pg.locator('text=クラウドへの保存に失敗').count()>0, '| text kept:', pg.input_value('textarea[aria-label="望む未来"]')=='失敗しても残る未来像')
    print('pageerrors', errs); b.close()
