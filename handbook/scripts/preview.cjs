// 앱 화면을 지어낸 회원으로 떠서, 서버 없이 눌러 볼 수 있는 한 파일로 만든다.
//   PGOPTIONS="-c demo.all_joined=on" npx tsx scripts/seed-demo.ts, npx next start 뒤에: node scripts/preview.cjs ../preview/index.html
// 개발용 DB의 연습 회원만 쓴다. 클럽 자료(load-docs)를 넣은 상태에서는 만들지 않는다.
const { chromium } = require('playwright'), pg = require('pg'), fs = require('node:fs'), path = require('node:path');
require('dotenv').config({ path: '.env.local', quiet: true });
const OUT = process.argv[2], U = process.env.APP_URL ?? 'http://127.0.0.1:3000';
if (!/127\.0\.0\.1|localhost/.test(process.env.DB_URL ?? '')) throw new Error('개발용 DB에서만 쓴다');

/** 사진 자리에 넣는 그림. 실제 사람 사진은 쓰지 않는다. */
const face = (n, spouse) => { const c = ['#8fa8c8', '#c9a27e', '#8fb39a', '#b79ac0', '#d0a0a0'][n % 5], h = spouse ? '#4a3a34' : '#2f343c';
  return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><path fill="${c}" d="M0 0h96v96H0z"/>${spouse ? `<path fill="${h}" d="M22 74V42a26 26 0 0 1 52 0v32z"/>` : ''}<path fill="#fff" d="M12 96c2-20 16-26 36-26s34 6 36 26z"/><path fill="#ecc9ab" d="M41 58h14v14a7 7 0 0 1-14 0z"/><ellipse cx="48" cy="44" rx="17" ry="20" fill="#f3d5ba"/><path fill="${h}" d="M30 42c-2-20 10-24 18-24s20 4 18 24c-3-8-8-12-18-12s-15 4-18 12z"/></svg>`); };

/** 미리보기 안에서 도는 작은 프로그램. 화면 옮기기와 이름 찾기만 한다. */
function client() {
  const $ = (s, p = document) => p.querySelector(s), main = $('main'), tabs = $('.tabs'), page = (u) => document.getElementById('p:' + u);
  let timer; const say = (t) => { const b = $('#say'); b.textContent = t; b.hidden = false; clearTimeout(timer); timer = setTimeout(() => { b.hidden = true; }, 3500); };
  const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ', cho = (s) => [...s].map((c) => { const n = c.charCodeAt(0) - 44032; return n >= 0 && n < 11172 ? CHO[Math.floor(n / 588)] : c; }).join('');
  const find = (q) => {
    const digits = q.replace(/\D/g, ''), phone = /^[\d -]+$/.test(q), list = $('ul.list', main); $('[name=q]', main).value = q; if (!q || !list) return;
    const note = (t) => { const d = document.createElement('div'); d.className = 'card'; d.innerHTML = '<p><b></b></p>'; $('b', d).textContent = t; list.replaceWith(d); };
    if (phone && digits.length < 4) return note('번호로 찾으려면 끝 4자리를 넣어 주세요.');
    let left = 0; for (const li of [...list.children]) {
      const name = $('.who b', li).textContent, tel = $('.call', li)?.getAttribute('href').replace(/\D/g, '') ?? '';
      const hit = phone ? tel.endsWith(digits) : /^[ㄱ-ㅎ ]+$/.test(q) ? cho(name).includes(q.replace(/ /g, '')) : $('.who > span:last-child', li).textContent.includes(q);
      if (hit) left++; else li.remove(); }
    if (!left) note('찾는 회원이 없습니다.');
  };
  const show = () => {
    const h = decodeURIComponent(location.hash.slice(1)) || '/', [u, qs] = h.split('?'), q = new URLSearchParams(qs).get('q');
    const t = page(h) ?? page(u) ?? page('/'); main.replaceChildren(t.content.cloneNode(true)); if (u === '/members' && q) find(q.trim());
    for (const a of tabs.querySelectorAll('a')) { const x = a.getAttribute('href').slice(1), on = x === '/' ? u === '/' : u.startsWith(x); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
    $('#say').hidden = true; scrollTo(0, 0);
  };
  const SAVE = '미리보기라서 저장되지 않습니다. 실제 앱에서는 됩니다.';
  addEventListener('hashchange', show);
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a'), b = e.target.closest('button');
    if (a) { const h = a.getAttribute('href') ?? ''; if (h.startsWith('#/')) return; e.preventDefault();
      say(h.startsWith('tel:') ? '실제 앱에서는 바로 전화가 걸립니다.' : h.startsWith('sms:') ? '실제 앱에서는 문자 화면이 열립니다.' : '미리보기에는 없는 기능입니다.'); }
    else if (b && b.type === 'button') say(SAVE);
  });
  document.addEventListener('submit', (e) => { e.preventDefault(); const f = e.target;
    if (f.matches('.search')) { const q = new FormData(f).get('q').trim(); location.hash = q ? '/members?q=' + encodeURIComponent(q) : '/members'; } else say(SAVE); });
  document.addEventListener('change', (e) => { if (e.target.matches('input[type=file]')) { e.target.value = ''; say('미리보기에는 사진이나 파일을 올릴 수 없습니다.'); } else if (e.target.matches('select')) say(SAVE); });
  show();
}

(async () => {
  const db = new pg.Client({ connectionString: process.env.DB_URL }); await db.connect();
  const ids = (await db.query(`select id, phone from public.people order by phone`)).rows;
  if (ids.length !== 36 || ids.some((r) => !r.phone.startsWith('010000010')) || (await db.query('select 1 from public.club_documents where title not like \'%연습용%\'')).rowCount) throw new Error('연습 회원만 있을 때 만든다. db reset 뒤 seed-demo만 실행한다.');
  const num = new Map(ids.map((r, i) => [r.id, i])), mates = ['고운별', '나래솔', '맑은샘', '새벽빛', '은가람', '참이슬비'];
  for (const [id, i] of num) { if (i % 3 !== 2) await db.query('update public.people set photo_path = $2 where id = $1', [id, `${id}/demo.webp`]);
    if (i % 3 === 0) await db.query(`insert into public.spouses (person_id, name, photo_path, consented_on) values ($1, $2, $3, current_date) on conflict (person_id) do nothing`, [id, mates[(i / 3) % 6], `${id}/spouse.webp`]); }
  await db.end();
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 390, height: 844 } }), p = await c.newPage();
  await p.goto(U + '/login'); await p.fill('[name=phone]', '010-0000-1004'); await p.click('text=인증번호 받기'); await p.fill('[name=code]', '123456'); await p.click('button:text-is("확인")'); await p.waitForSelector('.tabs');
  await c.route('**/api/photo/**', (r) => r.abort());
  const todo = ['/', '/privacy'], seen = new Set(todo), pages = {}; let shell, css;
  const work = async (t, list) => {
    for (const u of list) {
      let good = false; // 한 번 더 해 보고, 그래도 안 되면 빠진 채로 만들지 않고 멈춘다
      for (let n = 0; n < 3 && !good; n++) { const res = await t.goto(U + u, { waitUntil: 'load' }); good = res.status() === 200 && new URL(t.url()).pathname === u.split('?')[0]; if (!good) console.warn('다시', u, res.status(), t.url()); }
      if (!good) throw new Error('열리지 않는 화면: ' + u);
      await t.waitForTimeout(150); // 준비되면 풀리는 단추까지 기다린다
      const r = await t.evaluate(() => {
        for (const e of document.querySelectorAll('main input')) { if (e.type === 'hidden') { e.remove(); continue; } e.toggleAttribute('checked', e.checked); if (!['checkbox', 'radio', 'file'].includes(e.type)) e.setAttribute('value', e.value); }
        for (const e of document.querySelectorAll('main textarea')) e.textContent = e.value;
        for (const e of document.querySelectorAll('main option')) e.toggleAttribute('selected', e.selected);
        for (const e of document.querySelectorAll('main [action]')) e.removeAttribute('action');
        document.querySelectorAll('main script, main template').forEach((e) => e.remove());
        const css = [...document.styleSheets].flatMap((s) => [...s.cssRules]).filter((r) => !(r instanceof CSSFontFaceRule)).map((r) => r.cssText).join('\n');
        return { main: (document.querySelector('main') ?? document.body).innerHTML, top: document.querySelector('header.top')?.outerHTML, tabs: document.querySelector('.tabs')?.outerHTML, css, links: [...document.querySelectorAll('a[href^="/"]')].map((a) => a.getAttribute('href')) };
      });
      pages[u] = r.main; if (u === '/') { shell = r.top + '<main></main>' + r.tabs; css = r.css; }
      for (const l of r.links) if (!seen.has(l) && !l.startsWith('/api/')) { seen.add(l); todo.push(l); }
    }
  };
  // 한 단계씩, 화면 네 개로 나눠 훑는다
  const tabs4 = [p, ...await Promise.all([1, 2, 3].map(() => c.newPage()))];
  while (todo.length) { const now = todo.splice(0); await Promise.all(tabs4.map((t, i) => work(t, now.filter((_, k) => k % 4 === i)))); }
  await b.close();
  const fix = (h) => h.replaceAll(encodeURIComponent(U), encodeURIComponent('https://example.com')).replaceAll(U, 'https://example.com').replace(/src="\/api\/photo\/([0-9a-f-]{36})(\?spouse[^"]*)?"/g, (_, id, s) => `src="${face(num.get(id), !!s)}"`).replace(/href="\/(?!\/|api\/)/g, 'href="#/');
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;'), body = Object.entries(pages).map(([u, h]) => `<template id="p:${esc(decodeURIComponent(u))}">${fix(h)}</template>`).join('\n');
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><title>회원수첩 미리보기</title><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#14315E"><meta name="format-detection" content="telephone=no">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700&display=swap">
<style>${css}
#say{position:fixed;left:16px;right:16px;bottom:calc(88px + env(safe-area-inset-bottom));z-index:50;max-width:560px;margin:0 auto;padding:14px 18px;border-radius:12px;background:#14315E;color:#fff;font-weight:500;text-align:center}</style></head>
<body><p class="trial">미리보기입니다. 회원은 모두 지어낸 사람이고, 고쳐도 저장되지 않습니다.</p>${fix(shell)}<p id="say" role="status" hidden></p>
${body}
<script>(${client})()</script></body></html>
`);
  console.log(`화면 ${Object.keys(pages).length}개, ${Math.round(fs.statSync(OUT).size / 1024)}KB`);
})().catch((e) => { console.error(e); process.exit(1); });
