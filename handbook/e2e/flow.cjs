// 실제 브라우저로 처음부터 끝까지 눌러 본다. 먼저 `npm run seed` 결과의 token을 넘긴다: node e2e/flow.cjs <token> [화면을 저장할 폴더]
const { chromium } = require('playwright'), ExcelJS = require('exceljs'), sharp = require('sharp'), fs = require('fs');
const [, , TOKEN, OUT] = process.argv, URL0 = process.env.APP_URL ?? 'http://127.0.0.1:3000';
let bad = 0; const errors = [];
const ok = (name, cond, extra = '') => { if (!cond) bad++; console.log(cond ? '통과' : '실패', name, cond ? '' : extra); };
(async () => {
  const b = await chromium.launch();
  const open = async (w = 390) => { const c = await b.newContext({ viewport: { width: w, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ko-KR' }); const p = await c.newPage(); p.setDefaultTimeout(8000);
    p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && !/404|401/.test(m.text()) && errors.push(m.text())); return p; };
  const go = (p, u) => p.goto(URL0 + u, { waitUntil: 'networkidle' });
  const shot = async (p, n, full = false) => { if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await p.screenshot({ path: `${OUT}/${n}.png`, fullPage: full }); } };
  const text = (p) => p.locator('main').innerText();
  const otp = async (p, phone) => { await p.fill('[name=phone]', phone); await p.click('text=인증번호 받기'); await p.fill('[name=code]', '123456'); await p.click('button:text-is("확인")'); };
  const login = async (phone) => { const p = await open(); await go(p, '/login'); await otp(p, phone); await p.waitForSelector('.tabs'); return p; };

  let p = await open(); const boss = p;
  await go(p, '/members'); ok('로그인하지 않으면 로그인 화면으로 간다', p.url().endsWith('/login'));
  await shot(p, '01-login'); await go(p, '/join/' + TOKEN); await otp(p, '010-0000-1001'); await p.waitForSelector('[name=agree]'); await shot(p, '02-join', true);
  await p.fill('[name=name]', '한바다'); await p.check('[name=agree]'); await p.click('text=가입하기'); await p.waitForURL(/welcome/); ok('초대 링크로 회장이 가입한다', (await text(p)).includes('가입했습니다'));
  await shot(p, '03-me', true); await go(p, '/'); await shot(p, '04-home');
  await p.fill('[name=q]', 'ㅅㄹㅇ'); await p.click('button:text-is("찾기")'); await p.waitForSelector('text=서리안'); ok('초성으로 찾는다', (await p.locator('.list li').count()) === 1);
  await go(p, '/members?q=1005'); ok('끝 4자리로 찾는다', (await text(p)).includes('서리안'));
  ok('목록에 전화 버튼이 있다', (await p.locator('a.call').getAttribute('href')) === 'tel:01000001005');
  await go(p, '/members?q=1010'); ok('번호 비공개 회원은 끝 4자리로 안 나온다', (await text(p)).includes('찾는 회원이 없습니다'));
  await go(p, '/members?by=industry'); await p.click('.chips >> text=의료'); await p.waitForURL(/industry=/); ok('업종으로 찾는다', (await p.locator('.list li').count()) >= 2);
  await go(p, '/members'); await shot(p, '05-members'); ok('범위가 하나뿐이면 범위 버튼이 없다', !(await text(p)).includes('연결 클럽'));

  const m = await login('01000001006'); // 일반 회원
  await go(m, '/members?q=서리안'); await m.click('.who'); await m.waitForSelector('text=전화하기'); const card = m.url();
  ok('전화와 문자 링크', (await m.locator('a[href="tel:01000001005"]').count()) === 1 && (await m.locator('a[href="sms:01000001005"]').count()) === 1);
  await m.fill('textarea', '골프 약속 5월'); await m.click('text=메모 저장'); await m.waitForSelector('.msg.ok'); await m.reload(); ok('메모가 남는다', (await m.inputValue('textarea')) === '골프 약속 5월'); await shot(m, '06-card', true);
  await go(p, card.replace(URL0, '')); ok('회장도 남의 메모를 못 본다', (await p.inputValue('textarea')) === '');
  await go(m, '/admin'); ok('일반 회원은 관리자 메뉴에 못 들어간다', !m.url().includes('/admin'));
  ok('일반 회원은 명단을 내려받지 못한다', (await m.request.post(URL0 + '/api/roster')).status() === 403);
  await go(m, '/org'); await shot(m, '07-org'); const now = await text(m); await m.selectOption('[name=term]', { index: 1 }); await m.click('button:text-is("보기")'); await m.waitForURL(/term=/); ok('지난 회기 임원을 본다', (await text(m)).includes('2025-2026') && (await text(m)) !== now);

  // 사진
  await go(m, '/me'); await m.click('summary:text("사진 바꾸기")'); await m.setInputFiles('[name=photo]', { name: 'a.jpg', mimeType: 'image/jpeg', buffer: await sharp({ create: { width: 1200, height: 1600, channels: 3, background: '#7fa3d6' } }).jpeg().toBuffer() });
  await m.click('text=사진 올리기'); await m.waitForSelector('text=사진을 바꿨습니다'); const src = await m.locator('img.face').first().getAttribute('src');
  ok('사진이 보인다', (await p.request.get(URL0 + src)).status() === 200); ok('로그인하지 않으면 사진 주소를 알아도 막힌다', (await (await open()).request.get(URL0 + src)).status() === 401);
  const big = await sharp(require('crypto').randomBytes(3000 * 2400 * 3), { raw: { width: 3000, height: 2400, channels: 3 } }).jpeg({ quality: 95 }).toBuffer(); await go(m, '/me'); await m.click('summary:text("사진 바꾸기")'); await m.setInputFiles('[name=photo]', { name: 'big.jpg', mimeType: 'image/jpeg', buffer: big });
  const [sent] = await Promise.all([m.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/me')), m.click('text=사진 올리기')]); await m.waitForSelector('text=사진을 바꿨습니다'); const size = (sent.postDataBuffer() ?? Buffer.alloc(0)).length; ok('큰 휴대폰 사진은 줄여서 보낸다', big.length > 5e6 && size < 4e6, big.length + ' → ' + size);
  // 공개 범위
  await m.selectOption('form:has([value=photo]) select', 'private'); await m.waitForSelector('form:has([value=photo]) .msg.ok'); ok('사진을 비공개로 하면 바로 막힌다', (await p.request.get(URL0 + src)).status() === 404);
  await m.selectOption('form:has([value=phone]) select', 'private'); await m.waitForSelector('form:has([value=phone]) .msg.ok');
  const t2 = await login('01000001007'); const html = await (await t2.request.get(URL0 + '/members')).text(); ok('번호를 비공개로 하면 다른 회원의 화면 자료에 없다', html.includes('길가온') && !html.includes('01000001006') && !html.includes('010-0000-1006'));
  await go(m, '/me'); await m.click('summary:text("사업장")'); await m.fill('[name=company]', '가온 새이름'); await m.click('details[open] >> text=저장하기'); await m.waitForSelector('details[open] .msg.ok'); await m.reload(); await m.click('summary:text("사업장")'); ok('내 사업장을 고친다', (await m.inputValue('[name=company]')) === '가온 새이름');

  // 관리자
  await go(p, '/admin'); await shot(p, '08-admin'); await go(p, '/admin/import');
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('명단'); ws.addRow(['성명', '휴대폰', '생년월일', 'LC직책', '상호', '입회년도', '혈액형']);
  [['노을빛', '010-0000-1037', '1961.4.7.(음)', '이사', '노을 농원', '2012년 1월', 'A'], ['하늘봄', 1000001038, '1970-09-09', '', '', '', ''], ['틀린번', '010-000', '', '', '', '', ''], ['겹친이', '010-0000-1037', '', '', '', '', ''], ['이미있음', '010-0000-1005', '', '', '', '', ''], ['', '010-0000-1039', '', '', '', '', '']].forEach((r) => ws.addRow(r));
  await p.setInputFiles('[name=file]', { name: 'm.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from(await wb.xlsx.writeBuffer()) }); await p.click('text=미리보기'); await p.waitForSelector('text=3. 확인하고');
  const pv = await text(p); ok('올리기 전에 틀린 줄을 알려준다', /2명을 올릴 수 있고, 4줄/.test(pv) && ['4번째 줄', '번호가 틀렸', '2번째 줄과 번호가 겹', '이미 명단에', '이름이 없습니다', '혈액형'].every((x) => pv.includes(x)), pv); await shot(p, '09-import', true);
  await p.click('text=2명 올리기'); await p.waitForSelector('text=2명을 명단에 넣었습니다'); ok('명단을 올린다', true);
  await go(m, '/members?q=노을빛'); let x = await text(m); ok('가입 전 회원은 이름과 직책만 보인다', x.includes('이사') && x.includes('아직 가입 전') && !x.includes('농원'));
  await go(p, '/admin/signup'); await p.click('button:text-is("초대 링크 만들기")'); await p.waitForSelector('text=새 링크를'); const link = (await p.locator('p.body').innerText()).trim(); await shot(p, '10-invite');
  const n = await open(); await n.goto(link); await otp(n, '01000001037'); await n.fill('[name=name]', '노을빛'); await n.check('[name=agree]'); await n.click('text=가입하기'); await n.waitForURL(/welcome/); ok('명단에 있는 회원은 바로 가입된다', true);
  const w = await open(); await w.goto(link); await otp(w, '01000001040'); await w.fill('[name=name]', '모르는이'); await w.click('text=가입하기'); ok('동의하지 않으면 가입되지 않는다', w.url().includes('/join/')); await w.check('[name=agree]'); await w.click('text=가입하기'); await w.waitForSelector('text=승인을 기다리고'); ok('명단에 없으면 승인을 기다린다', true);
  await go(p, '/'); ok('홈에 가입 신청이 보인다', (await text(p)).includes('가입 신청 1건')); await go(p, '/admin/signup'); await shot(p, '11-approve', true); await p.click('text=승인하기'); await p.waitForSelector('text=기다리는 신청이 없습니다'); await go(w, '/'); ok('승인하면 바로 쓴다', (await text(w)).includes('누구를 찾으세요'));
  const guest = await open(); await go(guest, '/login'); await otp(guest, '01000001035').catch(() => {}); await guest.waitForTimeout(500); ok('초대 없이 새 번호로는 들어올 수 없다', !(await guest.locator('.tabs').count()));
  // 회원 사진 한꺼번에 올리기
  const pic = (c, w = 600, h = 800) => sharp({ create: { width: w, height: h, channels: 3, background: c } }).jpeg().toBuffer(), img = async (name, c) => ({ name, mimeType: 'image/jpeg', buffer: await pic(c) });
  const s5p = await login('01000001009'); await go(p, '/admin/photos'); await p.setInputFiles('input[type=file]', [await img('해솔민.jpg'.normalize('NFD'), '#a33'), await img('아라찬L(2).jpg', '#333'), await img('아라찬.jpg', '#3a3'), await img('단비온-아무개.jpg', '#33a'), await img('IMG_0042.jpg', '#aa3'), await img('길가온.jpg', '#3aa')]);
  await p.waitForSelector('text=회원 사진 3장'); const ph = await text(p); ok('사진 파일 이름으로 회원을 찾는다', /1장은 누구인지/.test(ph) && /배우자 사진 1장/.test(ph) && /1장은 뺐습니다/.test(ph) && ph.includes('동의를 확인하면') && ph.includes('이미 사진이 있어 그대로'), ph);
  await p.selectOption('select[aria-label^="IMG_0042"]', { label: '버들민' }); ok('배우자 동의를 확인하기 전에는 배우자 사진이 빠진다', (await p.locator('button.main').innerText()) === '사진 3장 올리기'); await p.check('label:has-text("배우자 본인들에게") input'); await shot(p, '15-photos', true); await p.click('text=사진 4장 올리기'); await p.waitForSelector('text=사진 4장을 올렸습니다');
  await go(s5p, '/members?q=단비온'); await s5p.click('.who'); await s5p.waitForSelector('img.mid'); await s5p.waitForTimeout(300); ok('회원 카드에 배우자 이름과 사진이 보인다', (await text(s5p)).includes('아무개') && await s5p.evaluate(() => document.querySelector('img.mid').naturalWidth === 480)); await shot(s5p, '16-spouse', true);
  await go(p, '/members'); ok('올린 사진이 명단에 보인다', (await p.locator('li:has-text("해솔민") img.face, li:has-text("아라찬") img.face, li:has-text("버들민") img.face').count()) === 3); await go(p, '/admin/log'); ok('사진 올린 기록이 남는다', (await text(p)).includes('회원 사진 올림'));
  await go(s5p, '/me'); await s5p.click('summary:text-is("배우자")'); await s5p.fill('[name=spouse_name]', '연습짝'); await s5p.click('details[open] >> label:has-text("배우자에게 동의를 받았습니다")'); await s5p.click('details[open] >> button:text-is("저장하기")'); await s5p.waitForSelector('text=배우자 사진 고르기');
  await s5p.setInputFiles('[name=photo] >> nth=1', await img('a.jpg', '#852')); await s5p.click('text=배우자 사진 올리기'); await s5p.waitForSelector('text=동의를 받은 뒤에 올릴'); await s5p.setInputFiles('[name=photo] >> nth=1', await img('a.jpg', '#852')); await s5p.click('text=올려도 된다는 동의를 받았습니다'); await s5p.click('text=배우자 사진 올리기'); await s5p.waitForSelector('img[alt="배우자 사진"]'); ok('본인이 배우자 이름과 사진을 넣는다', true);
  await s5p.click('text=배우자 사진 지우기'); await s5p.locator('button.red.grow').click(); await s5p.waitForSelector('img[alt="배우자 사진"]', { state: 'detached' }); ok('본인이 배우자 사진을 지운다', true);
  // 자세히 열기와 기록
  const id = card.split('/').pop(); await go(p, '/admin/members/' + id); ok('열기 전에는 집 주소가 없다', !(await p.content()).includes('연습용 주소')); await p.click('text=열어서 고치기'); await p.waitForSelector('[name=joined_on]'); ok('열면 고칠 수 있다', (await p.locator('[name=home_address]').inputValue()).includes('연습용 주소'));
  await p.fill('[name=sponsor_name]', '새스폰서'); await p.locator('button:text-is("저장하기")').click(); await p.waitForSelector('.msg.ok'); const s5 = await login('01000001005'); await go(s5, '/me'); ok('본인이 누가 열어 봤는지 본다', (await text(s5)).includes('한바다'));
  // 관리자가 아무도 없는 상태 막기
  await go(p, '/admin/officers'); await shot(p, '12-officers', true);
  const dl = await p.request.post(URL0 + '/api/roster'); ok('회장은 명단을 내려받고 기록이 남는다', dl.status() === 200); await go(p, '/admin/log'); ok('내려받기 기록', (await text(p)).includes('명단 내려받음'));
  await go(p, '/club'); await shot(p, '13-club');

  await p.evaluate(() => navigator.serviceWorker.ready); await p.context().setOffline(true); await p.goto(URL0 + '/members').catch(() => {}); const off = await p.locator('body').innerText(); ok('인터넷이 끊기면 안내만 나오고 명단은 남지 않는다', off.includes('인터넷이 끊겼습니다') && !off.includes('서리안'), off.slice(0, 80));
  await b.close();
  ok('화면 오류가 없다', errors.length === 0, errors.slice(0, 5).join(' | ')); console.log(bad ? `실패 ${bad}건` : '모두 통과'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error('멈춤:', e.message, errors); process.exit(1); });
