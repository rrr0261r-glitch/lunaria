# ログイン画面: 「登録済みのメールでログイン」と「はじめて登録する」が正しい Supabase Auth の呼び出しになるか(通信は横取り)
#  ・ログイン: POST /auth/v1/otp(create_user=false)。匿名ログイン中でも、既存のメールを匿名ユーザーに紐づけようとしない
#  ・はじめて登録(匿名ログイン中): PUT /auth/v1/user(同じユーザーにメールを紐づける)
#  ・登録済みのメールで「はじめて登録」→ 案内を出す
import os, json, time
from playwright.sync_api import sync_playwright
BASE = os.environ.get('BASE', 'http://localhost:3112')
results = []
def check(name, ok, info=''):
    results.append(ok); print(('PASS ' if ok else 'FAIL ') + name, info)
calls = []
ANON = {'access_token': 'tok-anon', 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': int(time.time()) + 3600, 'refresh_token': 'r', 'user': {'id': 'anon-1', 'is_anonymous': True}}
def handler(route, req):
    u = req.url
    if '/auth/v1/' in u:
        body = json.loads(req.post_data or '{}') if req.post_data else {}
        calls.append((req.method, u.split('/auth/v1/')[1].split('?')[0], body))
        if '/user' in u and req.method == 'PUT' and body.get('email') == 'taken@example.test':
            route.fulfill(status=422, json={'code': 'email_exists', 'msg': 'A user with this email address has already been registered'}); return
        route.fulfill(json={} if '/otp' in u else ANON['user']); return
    route.fulfill(json=[])
with sync_playwright() as p:
    b = p.chromium.launch(**({'executable_path': os.environ['PW_CHROME']} if os.environ.get('PW_CHROME') else {}))
    pg = b.new_page(viewport={'width': 390, 'height': 844}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.route('http://x.test/**', handler)
    pg.add_init_script('localStorage.setItem("sb-x-auth-token", %s); localStorage.setItem("lunaria_intro_seen","1")' % json.dumps(json.dumps(ANON)))
    pg.goto(BASE + '/login')
    check('default mode is login for existing accounts', pg.get_attribute('button:text-is("登録済みのメールでログイン")', 'aria-pressed') == 'true')
    pg.fill('input[aria-label="メールアドレス"]', 'a@example.test'); pg.click('button:text-is("リンクを送る")')
    pg.wait_for_selector('[role=status]')
    otp = [c for c in calls if c[1] == 'otp']
    check('login sends OTP without creating a user', len(otp) == 1 and otp[0][2].get('create_user') is False and otp[0][2].get('email') == 'a@example.test', otp)
    check('login does not attach email to the anonymous user', not any(c[0] == 'PUT' and c[1] == 'user' for c in calls))
    calls.clear()
    pg.click('button:text-is("はじめて登録する")')
    pg.fill('input[aria-label="メールアドレス"]', 'new@example.test'); pg.click('button:text-is("リンクを送る")')
    pg.wait_for_timeout(800)
    check('register while anonymous links email to same user', any(c[0] == 'PUT' and c[1] == 'user' and c[2].get('email') == 'new@example.test' for c in calls), calls)
    pg.fill('input[aria-label="メールアドレス"]', 'taken@example.test'); pg.click('button:text-is("リンクを送る")')
    check('already-registered email → guidance to log in', pg.wait_for_selector('text=このメールアドレスは登録済みです') is not None)
    check('no page errors', not errs, errs)
    b.close()
print(f'{sum(results)}/{len(results)} passed')
raise SystemExit(0 if all(results) else 1)
