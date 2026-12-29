// 폭 360px에서 글씨를 키워도 모든 화면이 깨지지 않는지 본다: node e2e/layout.cjs [화면을 저장할 폴더]
const { chromium } = require('playwright'), OUT = process.argv[2], URL0 = process.env.APP_URL ?? 'http://127.0.0.1:3000';
let bad = 0; const ok = (name, cond, extra = '') => { if (!cond) bad++; console.log(cond ? '통과' : '실패', name, cond ? '' : extra); };
(async () => {
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }), s = await c.newPage();
  const go = (p, u) => p.goto(URL0 + u, { waitUntil: 'load' }), shot = async (p, n) => { if (OUT) await p.screenshot({ path: `${OUT}/${n}.png` }); };
  await go(s, '/login'); await s.fill('[name=phone]', '010-0000-1004'); await s.click('text=인증번호 받기'); await s.fill('[name=code]', '123456'); await s.click('button:text-is("확인")'); await s.waitForSelector('.tabs');
  await go(s, '/members'); const id = (await s.locator('.list a.call').first().locator('xpath=../a[1]').getAttribute('href')).split('/').pop();
  await go(s, '/club'); const docs = await s.locator('a[href^="/club/"]').evaluateAll((l) => l.map((x) => x.getAttribute('href')));
  await go(s, '/events'); const evs = await s.locator('a[href^="/events/"]').evaluateAll((l) => l.map((x) => x.getAttribute('href')));
  await go(s, '/news'); const news = await s.locator('a[href^="/news/"]').evaluateAll((l) => l.map((x) => x.getAttribute('href')));
  await go(s, '/admin/dues'); const due = await s.locator('a[href*="title="]').first().getAttribute('href');
  await go(s, '/'); ok('디자인 파일이 적용된다', (await s.evaluate(() => getComputedStyle(document.body).backgroundColor)) === 'rgb(241, 244, 249)');
  for (const scale of [1, 1.6]) for (const u of ['/', '/members', '/members/' + id, '/org', '/events', '/club', '/me', '/admin', '/admin/members', '/admin/signup', '/admin/import', '/admin/photos', '/admin/officers', '/admin/docs', '/admin/club', '/admin/log', ...docs, evs[0], '/admin' + evs[0], '/admin' + evs.at(-1), '/news', news[0], '/admin/events', '/admin/news', '/admin/dues', due, '/admin/attendance', '/admin/term', '/privacy']) {
    await go(s, u); await s.addStyleTag({ content: `html{font-size:${17 * scale}px !important}details>*{display:grid}` }); await s.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
    const r = await s.evaluate(() => { const w = document.documentElement.clientWidth; const vis = (e) => { const b = e.getBoundingClientRect(); return b.width && b.height ? b : null; };
      return { over: document.documentElement.scrollWidth - w, cut: [...document.querySelectorAll('main *, header *, nav *')].filter((e) => { const b = vis(e); return b && (b.right > w + 1 || b.left < -1); }).slice(0, 3).map((e) => e.outerHTML.slice(0, 90)),
        small: [...document.querySelectorAll('a,button,select,summary,input:not([type=hidden],[type=checkbox])')].filter((e) => { const b = vis(e); return b && (b.height < 43.5 || b.width < 43.5); }).slice(0, 3).map((e) => e.outerHTML.slice(0, 90)),
        tiny: [...document.querySelectorAll('main *, nav *')].filter((e) => vis(e) && e.childNodes.length && [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 14.9).slice(0, 3).map((e) => e.outerHTML.slice(0, 90)) }; });
    if (r.over > 0 || r.cut.length || r.small.length || r.tiny.length) ok(`360px 글씨 ${scale * 100}% ${u}`, false, JSON.stringify(r)); else if (u === '/privacy') ok(`360px 글씨 ${scale * 100}%에서 모든 화면이 깨지지 않는다`, true);
    if (scale > 1 && ['/', '/members'].includes(u)) await shot(s, '14-big' + u.replace('/', '-'));
  }
  await b.close(); console.log(bad ? `실패 ${bad}건` : '모두 통과'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error('멈춤:', e.message); process.exit(1); });
