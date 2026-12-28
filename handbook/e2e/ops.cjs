// 행사, 출석, 알림, 회비, 소식, 회기 교체를 화면에서 눌러 본다. flow.cjs 다음에 돌린다: node e2e/ops.cjs [화면을 저장할 폴더]
// 알림은 실제 회사로 보내지 않는다. 이 컴퓨터 안의 가짜 알림 서버(https://localhost:8443)로 받아 풀어 본다.
const { chromium } = require('playwright'), https = require('https'), fs = require('fs'), crypto = require('crypto'), ece = require('http_ece'), pg = require('pg');
require('dotenv').config({ path: '.env.local', quiet: true });
const OUT = process.argv[2], CERT = process.env.PUSH_TEST_CERT, URL0 = process.env.APP_URL ?? 'http://127.0.0.1:3000';
if (!/127\.0\.0\.1|localhost/.test(process.env.DB_URL)) throw new Error('개발용 DB에서만 쓴다');
let bad = 0; const errors = [], ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? '통과' : '실패', n, c ? '' : String(x).slice(0, 400)); };
(async () => {
  const db = new pg.Client({ connectionString: process.env.DB_URL }); await db.connect();
  const b = await chromium.launch(), pages = [];
  const login = async (n) => { const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ko-KR' }), p = await c.newPage(); p.setDefaultTimeout(8000); pages.push(p);
    p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && errors.push(m.text()));
    await go(p, '/login'); await p.fill('[name=phone]', '0100000' + n); await p.click('text=인증번호 받기'); await p.fill('[name=code]', '123456'); await p.click('button:text-is("확인")'); await p.waitForSelector('.tabs'); return p; };
  const go = (p, u) => p.goto(URL0 + u, { waitUntil: 'networkidle' }), text = (p) => p.locator('main').innerText(), btn = (t) => `button:text-is("${t}")`;
  const shot = async (p, n) => { if (OUT) await p.screenshot({ path: `${OUT}/${n}.png` }); };
  const card = (p, t) => p.locator('section.card', { has: p.locator(`h2:text-is("${t}")`) });
  const [sec, tre, m, boss] = await Promise.all([login('1004'), login('1005'), login('1008'), login('1001')]);

  // 행사
  await shot(m, '20-home'); ok('홈에 다음 행사와 최근 소식 3개가 나온다', (await text(m)).includes('신년 월례회') && (await card(m, '최근 소식').locator('li').count()) === 3);
  ok('일반 회원 홈에는 관리 버튼이 없다', !/관리자 메뉴|회비 관리/.test(await text(m)));
  await m.click(btn('참석')); await m.waitForSelector('text=참석으로 알렸습니다'); ok('홈에서 바로 참석을 알린다', (await m.locator('button[aria-pressed=true]').innerText()).includes('참석'));
  await m.click('text=신년 월례회'); await m.waitForSelector('text=만날 회원'); await shot(m, '21-event'); await m.click(btn('불참')); await m.waitForSelector('text=불참으로 알렸습니다'); ok('답을 바꾼다', (await m.locator('button[aria-pressed=true]').innerText()).includes('불참'));
  const ev = m.url().split('/').pop(); ok('회원 화면에 남의 번호나 미응답 명단이 없다', !/0100000|미응답 회원/.test((await m.content()).replace(/-/g, '')));
  for (const u of ['/admin/events', '/admin/events/' + ev, '/admin/news', '/admin/dues', '/admin/term', '/admin/attendance']) { await go(m, u); if (m.url() !== URL0 + '/') ok('일반 회원은 못 들어간다 ' + u, false, m.url()); } ok('일반 회원은 관리 화면에 들어가지 못한다', true);

  // 앱 알림: 가짜 알림 서버로 실제로 보내 본다
  const got = []; let status = 201;
  const srv = https.createServer({ key: fs.readFileSync(CERT + '.key'), cert: fs.readFileSync(CERT + '.crt') }, (q, r) => { const c = []; q.on('data', (x) => c.push(x)); q.on('end', () => { got.push({ url: q.url, h: q.headers, body: Buffer.concat(c) }); r.writeHead(q.url === '/gone' ? 410 : status).end(); }); }).listen(8443);
  const dh = crypto.createECDH('prime256v1'); dh.generateKeys(); const auth = crypto.randomBytes(16).toString('base64url');
  const sub = (n, path) => db.query(`insert into public.push_subscriptions(person_id,endpoint,p256dh,auth) select id,$2,$3,$4 from public.people where phone=$1 on conflict (endpoint) do nothing`, ['0100000' + n, 'https://localhost:8443' + path, dh.getPublicKey('base64url'), auth]);
  await db.query(`delete from public.push_subscriptions where endpoint like 'https://localhost%'`); await sub('1007', '/a'); await sub('1008', '/b'); await sub('1009', '/gone');
  await go(sec, '/admin/events/' + ev); await shot(sec, '22-manage'); await sec.click('button:has-text("앱 알림 보내기")'); await sec.waitForSelector('.msg.ok');
  ok('답하지 않은 회원에게만 알림이 간다', got.map((x) => x.url).sort().join() === '/a,/gone' && /1명에게 보냈습니다/.test(await text(sec)), got.map((x) => x.url) + (await sec.locator('.msg').allInnerTexts()));
  const plain = JSON.parse(ece.decrypt(got.find((x) => x.url === '/a').body, { version: 'aes128gcm', privateKey: dh, authSecret: auth }).toString()); ok('알림 내용과 여는 화면이 맞고 암호로 간다', plain.title === '신년 월례회' && plain.url === '/events/' + ev && /^vapid /.test(got[0].h.authorization), JSON.stringify(plain));
  ok('없어진 휴대폰 주소는 지운다', (await db.query(`select 1 from public.push_subscriptions where endpoint like '%/gone'`)).rowCount === 0);
  const sms = await sec.locator('a[href^="sms:"]').first().getAttribute('href'); ok('알림을 안 켠 회원에게 문자 쓰기', /^sms:010\d{8}(,010\d{8})*\?body=/.test(sms) && decodeURIComponent(sms).includes('/events/' + ev) && !sms.includes('01000001007'), sms);
  // 간이 브라우저는 알림을 지원하지 않아 온전한 크롬으로 본다
  const full = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/opt/pw-browsers/chromium', args: ['--headless=new'] }), reg = await full.newContext(); await reg.grantPermissions(['notifications'], { origin: URL0 }); const w = await reg.newPage(); await w.goto(URL0 + '/login'); await w.evaluate(() => navigator.serviceWorker.ready);
  const cdp = await reg.newCDPSession(w); let rid; cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => { rid = e.registrations[0]?.registrationId ?? rid; }); await cdp.send('ServiceWorker.enable'); await w.waitForTimeout(300);
  await cdp.send('ServiceWorker.deliverPushMessage', { origin: URL0, registrationId: rid, data: JSON.stringify(plain) }); await w.waitForTimeout(700);
  const shown = await w.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => [n.title, n.body, n.data])); ok('휴대폰이 알림을 화면에 띄운다', shown[0]?.[0] === '신년 월례회' && shown[0][2] === plain.url, JSON.stringify(shown)); await full.close();
  await go(m, '/me'); ok('내 정보에 알림, 회비 칸이 있다', /앱 알림/.test(await text(m)) && /낼 회비가 없습니다/.test(await text(m))); await shot(m, '23-me');

  // 새 행사, 대신 답하기, 취소
  const d = (n) => new Date(Date.now() + n * 864e5 + 9 * 36e5).toISOString().slice(0, 10); got.length = 0;
  await go(sec, '/admin/events'); await sec.fill('[name=title]', '오늘 번개 모임'); await sec.fill('[name=starts_at]', d(0) + 'T23:59'); await sec.fill('[name=place]', '연습식당'); await sec.fill('[name=body]', '가'.repeat(600)); await sec.click(btn('행사 만들기')); await sec.waitForURL(/note=/);
  const ev2 = new URL(sec.url()).pathname.split('/').pop(); ok('행사를 만들면 알림이 간다', got.length === 2 && (await text(sec)).includes('2명에게 보냈습니다'), await text(sec));
  await go(m, '/events/' + ev2); ok('시간이 한국 시간으로 맞고 긴 글이 잘리지 않는다', (await text(m)).includes('오후 11:59') && (await text(m)).includes('가'.repeat(600)));
  await sec.click('summary:has-text("미응답 회원 보기")'); await sec.click('button:has([aria-label="길가온 참석으로 적기"])'); await sec.waitForFunction(() => document.body.innerText.includes('참석 1명 보기')); ok('전화로 들은 답을 대신 적는다', true);
  // 출석
  await sec.click('text=참석이라고 답한 1명 모두 출석'); await sec.click('button[aria-label="여름한 출석"]'); await sec.waitForSelector('text=출석 2명'); await sec.waitForTimeout(600); await go(sec, '/admin/events/' + ev2); ok('출석을 적으면 남는다', (await card(sec, '출석 체크').innerText()).includes('출석 2명')); await shot(sec, '24-attend');
  await go(m, '/me'); ok('본인이 자기 출석 횟수를 본다', /번 중 \d번 출석/.test(await text(m))); await go(sec, '/admin/attendance'); await shot(sec, '25-attendance'); ok('총무가 회원별 출석을 본다', /번 중/.test(await text(sec)));
  await go(sec, '/admin/events?copy=' + ev); ok('지난 행사를 본떠 만든다', (await sec.inputValue('[name=place]')) === '연습호텔 3층' && (await sec.inputValue('[name=title]')) === '신년 월례회'); await sec.fill('[name=title]', '취소할 행사'); await sec.fill('[name=starts_at]', d(5) + 'T10:00'); await sec.uncheck('[name=push]'); got.length = 0; await sec.click(btn('행사 만들기')); await sec.waitForURL(/admin\/events\/[0-9a-f-]{36}/); ok('알림을 끄고 만들면 가지 않는다', got.length === 0);
  await sec.click(btn('행사 취소하기')); await sec.locator('button.red', { hasText: '행사 취소하기' }).click(); await sec.waitForSelector('text=취소된 행사입니다'); await go(m, '/events'); ok('취소하면 회원에게 취소로 보이고 알림이 간다', (await text(m)).includes('취소됨') && got.length === 2); await shot(m, '26-events');

  // 소식
  await go(sec, '/admin/news'); await sec.selectOption('[name=kind]', 'family'); await sec.fill('[name=title]', '길가온님 모친상'); await sec.selectOption('[name=about_person]', { label: '윤슬찬' }); await sec.click(btn('올리기')); await sec.waitForURL(/\/news\/.*note=/); ok('경조사 소식에서 바로 전화한다', (await sec.locator('a.call').getAttribute('href')) === 'tel:01000001002');
  await go(m, '/news?kind=family'); ok('회원이 소식을 종류별로 본다', (await m.locator('.list li').count()) === 2 && (await m.locator('text=소식 쓰기').count()) === 0); await shot(m, '27-news');

  // 회비
  await go(tre, '/'); ok('재무는 회비 관리만 보인다', /회비 관리/.test(await text(tre)) && !/관리자 메뉴/.test(await text(tre))); await go(tre, '/admin/dues'); await shot(tre, '28-dues'); await tre.click('text=회원별로 보기'); await tre.waitForURL(/title=/);
  await tre.locator('.pick label', { hasText: '달빛온' }).click(); await tre.click(btn('고른 회원 완납으로 적기')); await tre.waitForSelector('text=낸 회원 21명'); ok('고른 회원을 완납으로 적는다', true); await shot(tre, '29-dues');
  const row = tre.locator('details', { hasText: '꽃잎새' }); await row.locator('summary').click(); await row.locator('[name=amount]').fill('400,000'); await row.locator(btn('낸 돈 적기')).click(); await row.locator('text=남은 금액은 300,000원입니다').waitFor(); await row.locator('[name=amount]').fill('100,000'); await row.locator(btn('낸 돈 적기')).click(); await tre.waitForSelector('text=꽃잎새 200,000원 남음'); ok('나눠 낸 돈을 적고 많이 적으면 막는다', true);
  await go(tre, '/admin/dues'); await tre.click('summary:text("회비 청구하기")'); await tre.fill('[name=title]', '행사 찬조'); await tre.fill('[name=amount]', '50,000원'); await tre.click('button:has-text("평생회원")'); await tre.click(btn('청구하기')); await tre.waitForSelector('.msg.ok'); ok('회원 구분으로 골라 청구한다', /명에게 청구했습니다/.test(await tre.locator('.msg.ok').innerText()));
  await go(sec, '/admin/dues'); ok('총무는 보기만 한다', /연회비/.test(await text(sec)) && !(await sec.locator('text=회비 청구하기').count())); await go(m, '/me'); ok('본인은 자기 회비만 본다', !/달빛온|꽃잎새/.test(await m.content()));

  // 회기 교체
  await go(sec, '/admin/term'); await sec.click(btn('다음 회기 준비 시작')); await sec.waitForSelector('text=지금 임원 가져오기'); await sec.click(btn('지금 임원 가져오기')); await sec.waitForSelector('text=명을 넣었습니다'); await sec.click('text=새 임원 넣고 빼기'); await sec.waitForSelector('text=다음 회기 임원'); await sec.selectOption('[name=person_id]', { label: '도하늘' }); await sec.click(btn('임원 넣기')); await sec.waitForSelector('text=저장했습니다'); await shot(sec, '30-next');
  await go(m, '/org'); ok('준비 중인 명단은 회원에게 보이지 않는다', !(await m.content()).includes('2027-2028') && (await text(m)).includes('한바다')); await go(sec, '/org'); ok('총무에게는 보이지만 처음엔 지금 회기가 나온다', (await sec.content()).includes('2027-2028') && (await sec.locator('main > p.sub').first().innerText()).includes('2026-2027'));
  await go(sec, '/admin/term'); ok('총무는 권한을 넘길 수 없다', !(await sec.locator(btn('권한 넘기기')).count())); await go(boss, '/admin/term'); await boss.selectOption('[name=president]', { label: '도하늘' }); await boss.selectOption('[name=secretary]', { label: '봄나래' }); await shot(boss, '31-term');
  await boss.click(btn('권한 넘기기')); await boss.locator('button.red', { hasText: '권한 넘기기' }).click(); await boss.waitForURL(URL0 + '/'); ok('넘긴 회장은 바로 관리 화면에서 나온다', !/관리자 메뉴/.test(await text(boss))); const neu = await login('1003'); ok('새 회장이 관리한다', /관리자 메뉴/.test(await text(neu)));
  // 나가면 알림도 끊긴다
  await go(m, '/me'); await m.click(btn('나가기')); await m.waitForURL(/login/); ok('나가기', true);
  ok('화면 오류가 없다', errors.length === 0, errors.slice(0, 4).join(' | ')); srv.close(); await db.end(); await b.close(); console.log(bad ? `실패 ${bad}건` : '모두 통과'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error('멈춤:', e.message, errors.slice(0, 3)); process.exit(1); });
