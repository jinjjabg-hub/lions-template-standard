import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anon, clean, db, link, member, newClub, one, rpc, scope, service, sql, type User } from './helpers';

let A: string, B: string, term: string, pres: User, sec: User, tre: User, m1: User, m2: User, off: User, b1: User, bSec: User;
const P = 'T운영', day = 86400000, at = (n: number) => new Date(Date.now() + n * day).toISOString();
const keys = { p_key: 'B'.repeat(87), p_auth: 'a'.repeat(22) }, ep = (x: string) => `https://fcm.googleapis.com/fcm/send/${x}`;
const event = (n: number, d = {}, who = sec) => rpc(who, 'save_event', { p_club: A, p_event: null, d: { title: '월례회', starts_at: at(n), place: '연습 회관', ...d } });

beforeAll(async () => {
  await clean(P);
  A = await newClub(P + 'A'); B = await newClub(P + 'B'); term = await one('select app.current_term()');
  pres = await member(A, '오회장', '01000002301', { role: 'president' }); sec = await member(A, '오총무', '01000002302', { role: 'secretary' });
  tre = await member(A, '오재무', '01000002303', { role: 'treasurer' }); m1 = await member(A, '오하나', '01000002304'); m2 = await member(A, '오두리', '01000002305');
  off = await member(A, '오미가입', '01000002306', { joined: false });
  b1 = await member(B, '비하나', '01000002311'); bSec = await member(B, '비총무', '01000002312', { role: 'secretary' });
  await link(A, B);
}, 60000);
afterAll(async () => { await clean(P); await db.end(); });

describe('관리자가 올리는 회원 사진', () => {
  const put = (u: User, id: string, path = `${id}/${crypto.randomUUID()}.webp`) => rpc(u, 'admin_set_photo', { p_club: A, p_person: id, p_path: path });
  it('회장과 총무만 우리 클럽 회원에게 넣고, 기록이 남는다', async () => {
    await put(sec, m1.id); await put(sec, m1.id); await put(pres, off.id);
    for (const u of [m2, tre, bSec, b1]) { await expect(put(u, m1.id)).rejects.toThrow('권한'); await expect(rpc(u, 'photo_targets', { p_club: A })).rejects.toThrow('권한'); }
    await expect(put(sec, b1.id)).rejects.toThrow('우리 클럽'); await expect(put(sec, m1.id, `${m2.id}/a.webp`)).rejects.toThrow('저장하지'); await expect(put(sec, m1.id, '../a.webp')).rejects.toThrow('저장하지');
    expect((await sql(`select 1 from public.audit_logs where club_id=$1 and action='set_photo'`, [A])).length).toBe(3);
    expect(+(await one('select count(*) from app.photo_trash where path like $1', [m1.id + '/%']))).toBe(1);
  });
  it('올려도 가입하지 않은 회원의 사진과 비공개 사진은 보이지 않는다', async () => {
    expect(await rpc(m2, 'photo_path', { p_person: m1.id })).toContain(m1.id); expect(await rpc(m2, 'photo_path', { p_person: off.id })).toBeNull();
    await scope(m1, 'photo', 'private'); expect(await rpc(m2, 'photo_path', { p_person: m1.id })).toBeNull(); await scope(m1, 'photo', 'club');
  });
  it('배우자 사진은 배우자 동의를 확인한 때만 넣고, 우리 클럽에만 보인다', async () => {
    const put2 = (u: User, id: string, ok = true, path = `${id}/${crypto.randomUUID()}.webp`) => rpc(u, 'admin_set_spouse', { p_club: A, p_person: id, p_name: '배우자가', p_path: path, p_consented: ok });
    const see = (u: User, id = m1.id) => rpc(u, 'spouse_photo_path', { p_person: id });
    await expect(put2(sec, m1.id, false)).rejects.toThrow('동의'); await expect(put2(sec, m1.id, true, `${m2.id}/a.webp`)).rejects.toThrow('저장하지'); await expect(put2(sec, b1.id)).rejects.toThrow('우리 클럽');
    for (const u of [m2, tre, bSec]) await expect(put2(u, m1.id)).rejects.toThrow('권한');
    await put2(sec, m1.id); await put2(sec, off.id);
    expect(await see(m2)).toContain(m1.id); expect(await rpc(m2, 'member_card', { p_person: m1.id })).toMatchObject({ spouse_name: '배우자가', has_spouse_photo: true });
    expect(await see(m2, off.id)).toBeNull(); expect(await see(b1)).toBeNull(); expect(JSON.stringify(await rpc(b1, 'member_card', { p_person: m1.id }))).not.toMatch(/spouse|배우자가/);
    expect(JSON.stringify(await rpc(m1, 'my_profile'))).not.toContain('.webp');
    await scope(m1, 'spouse', 'private'); expect(await see(m2)).toBeNull(); expect(JSON.stringify(await rpc(m2, 'member_card', { p_person: m1.id }))).not.toMatch(/spouse|배우자가/); expect(await see(m1)).toContain(m1.id); await scope(m1, 'spouse', 'club');
  });
  it('본인이 배우자 사진을 지우거나 배우자를 지우면 파일도 버린다', async () => {
    const old = await rpc(m1, 'spouse_photo_path', { p_person: m1.id }), next = `${m1.id}/${crypto.randomUUID()}.webp`, trashed = async (x: string) => (await sql('select 1 from app.photo_trash where path=$1', [x])).length;
    await expect(rpc(m1, 'set_my_spouse_photo', { p_path: `${m2.id}/a.webp` })).rejects.toThrow('저장하지'); await expect(rpc(m2, 'set_my_spouse_photo', { p_path: `${m2.id}/a.webp` })).rejects.toThrow('이름을 먼저');
    await rpc(m1, 'set_my_spouse_photo', { p_path: next }); expect([await trashed(old), await trashed(next)]).toEqual([1, 0]);
    await rpc(m1, 'save_my_spouse', { p_name: '', p_phone: '', p_consented: false }); expect(await trashed(next)).toBe(1); expect(await rpc(m2, 'spouse_photo_path', { p_person: m1.id })).toBeNull();
  });
});

describe('행사와 출석', () => {
  it('총무가 행사를 만들고, 회원은 답하고 바꿀 수 있다', async () => {
    const id = await event(3);
    await rpc(m1, 'answer_event', { p_event: id, p_answer: 'no' }); await rpc(m1, 'answer_event', { p_event: id, p_answer: 'yes' }); await rpc(m2, 'answer_event', { p_event: id, p_answer: 'yes' });
    const d = await rpc(m1, 'event_detail', { p_event: id });
    expect(d).toMatchObject({ answer: 'yes', manage: false, counts: { yes: 2, no: 0, none: 4, attended: 0 } });
    expect(d.going.map((x: any) => x.name)).toEqual(['오두리']); expect(JSON.stringify(d)).not.toContain('0100000');
    expect((await rpc(m1, 'list_events', { p_club: A }))[0].id).toBe(id);
  });
  it('회원은 행사를 만들거나 남의 답변과 출석을 볼 수 없다', async () => {
    const id = await event(4); await rpc(m2, 'answer_event', { p_event: id, p_answer: 'no' });
    for (const u of [m1, tre, bSec]) {
      await expect(event(3, {}, u)).rejects.toThrow(/권한/); await expect(rpc(u, 'event_roster', { p_event: id })).rejects.toThrow(/권한/);
      await expect(rpc(u, 'set_attendance', { p_event: id, p_persons: [u.id], p_on: true })).rejects.toThrow(/권한/); await expect(rpc(u, 'cancel_event', { p_event: id, p_on: true })).rejects.toThrow(/권한/);
      await expect(rpc(u, 'queue_push', { p_kind: 'event_new', p_id: id })).rejects.toThrow(/권한/); await expect(rpc(u, 'attendance_list', { p_club: A, p_term: term })).rejects.toThrow(/권한/);
      expect((await u.c.from('event_responses').select('*').eq('person_id', m2.id)).data).toEqual([]);
    }
    expect((await m1.c.from('event_responses').insert({ event_id: id, club_id: A, person_id: m1.id, attended: true })).error).not.toBeNull();
    expect((await m2.c.from('event_responses').update({ attended: true }).eq('person_id', m2.id)).error).not.toBeNull();
  });
  it('연결된 클럽 회원은 우리끼리 여는 행사를 볼 수도 답할 수도 없다', async () => {
    const id = await event(5);
    expect(await rpc(b1, 'event_detail', { p_event: id })).toBeNull(); expect(await rpc(b1, 'list_events', { p_club: A })).toEqual([]);
    expect((await b1.c.from('events').select('*').eq('id', id)).data).toEqual([]);
    await expect(rpc(b1, 'answer_event', { p_event: id, p_answer: 'yes' })).rejects.toThrow(/볼 수 없는/);
  });
  it('마감, 시작, 취소 뒤에는 답할 수 없고 총무는 전화로 받은 답을 대신 적는다', async () => {
    const closed = await event(3), begun = await event(-0.01), off1 = await event(3);
    await sql(`update public.events set answer_until = app.today() - 1 where id = $1`, [closed]); await rpc(sec, 'cancel_event', { p_event: off1, p_on: true });
    await expect(rpc(m1, 'answer_event', { p_event: closed, p_answer: 'yes' })).rejects.toThrow(/마감/);
    await expect(rpc(m1, 'answer_event', { p_event: begun, p_answer: 'yes' })).rejects.toThrow(/시작/); await expect(rpc(m1, 'answer_event', { p_event: off1, p_answer: 'yes' })).rejects.toThrow(/취소/);
    await rpc(sec, 'admin_answer', { p_event: closed, p_person: off.id, p_answer: 'yes' });
    expect((await rpc(sec, 'event_roster', { p_event: closed })).find((x: any) => x.person_id === off.id).answer).toBe('yes');
    await expect(rpc(sec, 'admin_answer', { p_event: closed, p_person: b1.id, p_answer: 'yes' })).rejects.toThrow(/우리 클럽/);
    await expect(rpc(sec, 'remove_event', { p_event: closed })).rejects.toThrow(/지울 수 없습니다/); await rpc(sec, 'remove_event', { p_event: off1 });
    await expect(event(3, { answer_until: at(9).slice(0, 10) })).rejects.toThrow(/마감/); await expect(event(3, { starts_at: '내일' })).rejects.toThrow(/날짜/);
  });
  it('출석은 행사 날부터 적고, 둘 다 출석한 자리만 "함께한 자리"에 나온다', async () => {
    const past = await event(-2, { title: '지난 봉사' }), later = await event(6);
    await expect(rpc(sec, 'set_attendance', { p_event: later, p_persons: [m1.id], p_on: true })).rejects.toThrow(/행사 날부터/);
    await rpc(sec, 'set_attendance', { p_event: past, p_persons: [m1.id, m2.id], p_on: true });
    const together = async () => (await rpc(m1, 'member_card', { p_person: m2.id })).together.map((x: any) => x.title);
    expect(await together()).toEqual(['지난 봉사']);
    expect(await rpc(m1, 'my_attendance', { p_club: A })).toEqual({ total: 1, attended: 1 });
    await rpc(sec, 'set_attendance', { p_event: past, p_persons: [m2.id], p_on: false });
    expect(await together()).toEqual([]); expect(await rpc(m2, 'my_attendance', { p_club: A })).toEqual({ total: 1, attended: 0 });
    expect(await rpc(b1, 'my_attendance', { p_club: A })).toBeNull();
    await expect(rpc(sec, 'cancel_event', { p_event: past, p_on: true })).rejects.toThrow(/취소할 수 없습니다/);
  });
});

describe('소식', () => {
  it('회장과 총무만 쓰고, 우리 클럽 회원만 본다', async () => {
    const d = { kind: 'family', title: '오두리님 자녀 결혼', body: '축하해 주세요', about_person: m2.id };
    const id = await rpc(sec, 'save_notice', { p_club: A, p_notice: null, d });
    expect((await m1.c.from('notices').select('title').eq('id', id)).data).toEqual([{ title: d.title }]);
    expect((await b1.c.from('notices').select('title').eq('id', id)).data).toEqual([]); expect((await anon().from('notices').select('title')).data ?? []).toEqual([]);
    for (const u of [m1, tre, bSec]) await expect(rpc(u, 'save_notice', { p_club: A, p_notice: id, d })).rejects.toThrow(/권한/);
    await expect(rpc(bSec, 'save_notice', { p_club: B, p_notice: id, d: { title: '바꿔치기' } })).rejects.toThrow(/없는 소식/); await expect(rpc(bSec, 'remove_notice', { p_club: B, p_notice: id })).rejects.toThrow(/없는 소식/);
    await expect(rpc(sec, 'save_notice', { p_club: A, p_notice: null, d: { ...d, about_person: b1.id } })).rejects.toThrow(/우리 클럽/);
    const long = '가'.repeat(4900); await rpc(sec, 'save_notice', { p_club: A, p_notice: id, d: { ...d, body: long } }); expect((await m1.c.from('notices').select('body').eq('id', id)).data![0].body).toBe(long);
    await expect(rpc(sec, 'save_notice', { p_club: A, p_notice: id, d: { ...d, body: long + long } })).rejects.toThrow(/5,000자/);
    expect((await m1.c.from('notices').update({ title: 'x' }).eq('id', id)).error).not.toBeNull();
  });
});

describe('앱 알림', () => {
  it('미응답자에게만 줄 세우고, 휴대폰 주소는 아무도 읽을 수 없다', async () => {
    await rpc(m1, 'save_push', { p_endpoint: ep('m1'), ...keys }); await rpc(m2, 'save_push', { p_endpoint: ep('m2'), ...keys }); await rpc(b1, 'save_push', { p_endpoint: ep('b1'), ...keys });
    const id = await event(3); await rpc(m1, 'answer_event', { p_event: id, p_answer: 'yes' });
    const q = await rpc(sec, 'queue_push', { p_kind: 'event_remind', p_id: id }); expect(q).toMatchObject({ reach: 1, missing: 3 });
    for (const u of [m1, sec, pres]) { expect((await u.c.rpc('push_take', { p_batch: q.batch })).error).not.toBeNull(); expect((await u.c.from('push_subscriptions').select('*')).error).not.toBeNull(); }
    const sent = (await service.rpc('push_take', { p_batch: q.batch })).data!; expect(sent.map((x: any) => x.endpoint)).toEqual([ep('m2')]); expect(sent[0].url).toBe('/events/' + id);
    expect((await service.rpc('push_take', { p_batch: q.batch })).data).toEqual([]);
    await expect(rpc(sec, 'queue_push', { p_kind: 'event_remind', p_id: id })).rejects.toThrow(/한 시간/);
  });
  it('엉뚱한 주소는 받지 않고, 로그인을 끊으면 알림도 끊긴다', async () => {
    for (const bad of ['http://fcm.googleapis.com/x', 'https://127.0.0.1/x', 'https://fcm.googleapis.com.evil.test/x', 'https://fcm.googleapis.com@evil.test/x', 'https://evil.test/fcm.googleapis.com/'])
      await expect(rpc(m1, 'save_push', { p_endpoint: bad, ...keys })).rejects.toThrow(/켤 수 없습니다/);
    await rpc(m1, 'save_push', { p_endpoint: ep('m2'), ...keys }); // 같은 휴대폰을 다른 사람이 쓰면 앞사람에게는 가지 않는다
    expect(await sql('select person_id from public.push_subscriptions where endpoint=$1', [ep('m2')])).toEqual([{ person_id: m1.id }]);
    const t = await member(A, '오잠깐', '01000002307'); await rpc(t, 'save_push', { p_endpoint: ep('t'), ...keys }); await rpc(sec, 'unlink_account', { p_club: A, p_person: t.id });
    expect(await sql('select 1 from public.push_subscriptions where endpoint=$1', [ep('t')])).toEqual([]); await rpc(sec, 'withdraw_member', { p_club: A, p_person: t.id });
  });
});

describe('회비', () => {
  let c1: string;
  it('재무와 회장만 적고, 같은 회비는 두 번 청구되지 않는다', async () => {
    const d = { p_club: A, p_term: term, p_title: '연회비', p_amount: 300000, p_due: '2026-10-31', p_persons: [m1.id, m2.id] };
    for (const u of [sec, m1, bSec]) await expect(rpc(u, 'add_dues', d)).rejects.toThrow(/권한/);
    expect(await rpc(tre, 'add_dues', d)).toEqual({ added: 2, skipped: 0 }); expect(await rpc(pres, 'add_dues', { ...d, p_persons: [m1.id, m2.id, sec.id] })).toEqual({ added: 1, skipped: 2 });
    await expect(rpc(tre, 'add_dues', { ...d, p_title: '몰래', p_persons: [b1.id] })).rejects.toThrow(/우리 클럽/); await expect(rpc(tre, 'add_dues', { ...d, p_amount: -1 })).rejects.toThrow(/금액/);
    c1 = await one('select id from public.dues_charges where person_id=$1', [m1.id]);
  });
  it('나눠 낸 돈을 더하고, 더 많이 적거나 두 사람이 동시에 적어도 넘치지 않는다', async () => {
    const pay = (u: User, a: number, day0 = '2026-12-01') => rpc(u, 'add_payment', { p_charge: c1, p_amount: a, p_paid_on: day0 });
    await pay(tre, 100000); await expect(pay(tre, 200001)).rejects.toThrow(/200,000원/); await expect(pay(tre, 1, '2099-01-01')).rejects.toThrow(/날짜/); await expect(pay(sec, 1)).rejects.toThrow(/권한/);
    const r = await Promise.allSettled([pay(tre, 150000), pay(pres, 150000)]); expect(r.filter((x) => x.status === 'fulfilled').length).toBe(1);
    await rpc(tre, 'pay_in_full', { p_charges: [c1], p_paid_on: '2026-12-02' }); expect(Number(await one('select sum(amount) from public.dues_payments where charge_id=$1', [c1]))).toBe(300000);
    await expect(rpc(tre, 'remove_charge', { p_charge: c1 })).rejects.toThrow(/지울 수 없습니다/);
    const y = await one('select id from public.dues_payments where charge_id=$1 and amount=50000', [c1]); await expect(rpc(sec, 'remove_payment', { p_payment: y })).rejects.toThrow(/권한/); await rpc(tre, 'remove_payment', { p_payment: y });
  });
  it('미납은 본인과 회장, 총무, 재무에게만 간다', async () => {
    const see = async (u: { c: User['c'] }) => ((await u.c.from('dues_charges').select('person_id, dues_payments(amount)').eq('club_id', A)).data ?? []).length;
    expect([await see(pres), await see(sec), await see(tre), await see(m1), await see(m2)]).toEqual([3, 3, 3, 1, 1]); expect([await see(b1), await see(bSec), await see({ c: anon() })]).toEqual([0, 0, 0]);
    expect((await m2.c.from('dues_payments').select('*')).data).toEqual([]); expect(JSON.stringify(await rpc(m2, 'member_card', { p_person: m1.id }))).not.toMatch(/연회비|300000/);
    expect((await m1.c.from('dues_charges').update({ amount: 1 }).eq('id', c1)).error).not.toBeNull(); expect((await m1.c.from('dues_payments').insert({ charge_id: c1, amount: 1, paid_on: '2026-12-01' })).error).not.toBeNull();
  });
  it('완전히 지운 회원은 회비에 이름만 남고, 5년이 지나면 그 기록도 지운다', async () => {
    const x = await member(A, '오떠난', '01000002308'), old = '2019-07-01'; await sql('insert into public.terms(starts_on) values ($1) on conflict do nothing', [old]);
    const t0 = await one('select id from public.terms where starts_on=$1', [old]); await rpc(tre, 'add_dues', { p_club: A, p_term: t0, p_title: '옛 회비', p_amount: 1000, p_due: null, p_persons: [x.id] });
    await rpc(sec, 'withdraw_member', { p_club: A, p_person: x.id }); await rpc(sec, 'erase_now', { p_club: A, p_person: x.id });
    expect(await sql(`select person_id, person_name from public.dues_charges where title='옛 회비'`)).toEqual([{ person_id: null, person_name: '오떠난' }]);
    await sql('select app.purge_withdrawn(30)'); expect(await sql(`select 1 from public.dues_charges where title='옛 회비'`)).toEqual([]);
  });
});

describe('회기 교체', () => {
  it('다음 회기 명단은 회장과 총무만 보며 준비하고, 지난 명단은 그대로다', async () => {
    const put = (t: string, u: User, title: string, c?: string) => rpc(sec, 'save_position', { p_club: A, p_term: t, p_person: u.id, p_title: title, p_committee: c });
    await put(term, pres, '회장'); await put(term, sec, '총무'); await put(term, m2, '이사'); await put(term, m2, '위원장', '국제친선');
    await expect(rpc(m1, 'start_next_term', { p_club: A })).rejects.toThrow(/권한/);
    await rpc(sec, 'save_club_term', { p_club: A, p_term: term, p_ordinal: 67, p_slogan: '함께' }); const nxt = await rpc(sec, 'start_next_term', { p_club: A });
    expect(await rpc(sec, 'copy_officers', { p_club: A })).toBe(3); await expect(rpc(sec, 'copy_officers', { p_club: A })).rejects.toThrow(/이미/);
    await put(nxt, m1, '회장'); const org = async (u: User, t: string) => (await rpc(u, 'club_org', { p_club: A, p_term: t })).map((o: any) => `${o.title} ${o.name}`);
    expect(await org(sec, nxt)).toEqual(['회장 오하나', '직전회장 오회장', '이사 오두리', '위원장 오두리']); expect(await org(m1, nxt)).toEqual([]);
    expect((await rpc(sec, 'club_terms_list', { p_club: A })).find((t: any) => t.is_next).ordinal).toBe(68); expect((await rpc(m1, 'club_terms_list', { p_club: A })).some((t: any) => t.is_next)).toBe(false);
    expect((await rpc(m2, 'member_card', { p_person: m1.id })).positions).toEqual([]); // 준비 중인 직책은 회원 카드에도 나오지 않는다
    expect(await org(m1, term)).toEqual(['회장 오회장', '총무 오총무', '이사 오두리', '위원장 오두리']);
    // 7월 1일이 되면 저절로 새 명단이 지금 회기가 된다 (날짜를 바꿔 보고 되돌린다)
    const k = await db.connect();
    try {
      await k.query('begin'); const s = (await k.query('select starts_on::text s from public.terms where id=$1', [nxt])).rows[0].s;
      await k.query(`create or replace function app.today() returns date language sql stable set search_path = '' as $$ select '${s}'::date $$`);
      await k.query(`select set_config('request.jwt.claims', json_build_object('sub', (select user_id from public.accounts where person_id=$1))::text, true)`, [m1.id]); await k.query('set local role authenticated');
      const now = (await k.query('select public.club_org($1,$2) o, public.club_org($1,$3) p', [A, nxt, term])).rows[0]; expect(now.o[0]).toMatchObject({ title: '회장', name: '오하나' }); expect(now.p[0]).toMatchObject({ title: '회장', name: '오회장' });
      expect((await k.query('select public.member_card($1) c', [m1.id])).rows[0].c.title).toBe('회장');
    } finally { await k.query('rollback'); k.release(); }
  });
  it('권한은 한 번에 넘어가고, 안 되면 아무것도 바뀌지 않는다', async () => {
    const roles = async () => (await sql(`select p.name, r.role from public.club_roles r join public.people p on p.id=r.person_id where r.club_id=$1 and revoked_at is null order by 2,1`, [A])).map((r: any) => `${r.role} ${r.name}`);
    const go = (u: User, a: User | null, b: User | null, c: User | null = null) => rpc(u, 'hand_over', { p_club: A, p_president: a?.id ?? null, p_secretary: b?.id ?? null, p_treasurer: c?.id ?? null }), before = await roles();
    await expect(go(sec, m1, m2)).rejects.toThrow(/권한/); await expect(go(pres, m1, off)).rejects.toThrow(/가입하지 않았습니다/); await expect(go(pres, m1, null)).rejects.toThrow(/모두/); await expect(go(pres, m1, b1)).rejects.toThrow(/우리 클럽/);
    expect(await roles()).toEqual(before);
    expect((await rpc(sec, 'handover_status', { p_club: A }))[0]).toMatchObject({ officer: { name: '오회장' }, holders: [{ name: '오회장' }] });
    await go(pres, m1, m2, tre); expect(await roles()).toEqual(['president 오하나', 'secretary 오두리', 'treasurer 오재무']);
    await expect(rpc(sec, 'admin_roster', { p_club: A })).rejects.toThrow(/권한/); expect((await rpc(m2, 'admin_roster', { p_club: A })).length).toBeGreaterThan(3);
    await scope(m1, 'phone', 'club');
  });
});
