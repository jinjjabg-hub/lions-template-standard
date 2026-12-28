import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anon, clean, db, login, member, newClub, one, rpc, search, sql, type User } from './helpers';

let A: string, B: string, pres: User, sec: User, bPres: User, term: string;
const names = (l: any[]) => l.map((x) => x.name).sort();

beforeAll(async () => {
  await clean('T흐름');
  A = await newClub('T흐름A'); B = await newClub('T흐름B'); term = await one('select app.current_term()');
  pres = await member(A, '하회장', '01000002201', { role: 'president' });
  sec = await member(A, '하총무', '01000002202', { role: 'secretary' });
  bPres = await member(B, '파회장', '01000002211', { role: 'president' });
}, 60000);
afterAll(async () => { await clean('T흐름'); await db.end(); });

describe('명단 올리기와 가입', () => {
  it('엑셀 명단을 넣으면 겹치거나 틀린 번호는 빠진다', async () => {
    const rows = [
      { name: '이새봄', phone: '010-0000-2221', titles: '이사, 국제친선 위원장', company: '새봄상사', joined_on: '2015-06-01', member_type: '평생회원', birth_date: '1955-08-07', birth_lunar: 'true' },
      { name: '이새봄둘', phone: '01000002221' }, { name: '김틀림', phone: '010-12' }, { name: '', phone: '01000002229' }, { name: '하회장', phone: '01000002201' },
      { name: '박번호없음', phone: '' }, { name: '정가을', phone: '+82 10-0000-2222' }];
    expect(await rpc(sec, 'import_members', { p_club: A, p_rows: rows })).toEqual({ added: 3, skipped: 4 });
    expect((await search(sec, '이새봄'))[0]).toMatchObject({ title: '이사, 국제친선 위원장', joined: false, company: null, phone: null });
  });
  it('초대 링크와 인증한 번호가 명단과 맞으면 바로 가입된다', async () => {
    const token = await rpc(sec, 'create_invite', { p_club: A });
    expect((await anon().rpc('invite_info', { p_token: token })).data).toBe('T흐름A');
    expect((await anon().rpc('invite_info', { p_token: 'x' })).data).toBeNull();
    const u = { c: await login('01000002221') };
    await expect(rpc(u, 'join_club', { p_token: token, p_name: '이새봄', p_agree: false })).rejects.toThrow(/동의/);
    await expect(rpc(u, 'join_club', { p_token: 'bad', p_name: '이새봄', p_agree: true })).rejects.toThrow(/초대 링크/);
    expect(await rpc(u, 'join_club', { p_token: token, p_name: '이 새봄', p_agree: true })).toBe('joined');
    expect((await search(sec, '이새봄'))[0]).toMatchObject({ joined: true, company: '새봄상사', phone: '01000002221' });
    expect(await rpc(u, 'join_club', { p_token: token, p_name: '이새봄', p_agree: true })).toBe('joined');
  });
  it('번호나 이름이 명단과 다르면 총무 승인을 기다리고, 그동안 아무도 볼 수 없다', async () => {
    const token = await rpc(sec, 'create_invite', { p_club: A });
    const w = { c: await login('01000002222') }; // 번호는 정가을, 이름이 다름
    expect(await rpc(w, 'join_club', { p_token: token, p_name: '다른이름', p_agree: true })).toBe('pending');
    const n = { c: await login('01000002223') };
    expect(await rpc(n, 'join_club', { p_token: token, p_name: '박번호없음', p_agree: true })).toBe('pending');
    expect(await rpc(n, 'search_members')).toEqual([]);
    expect((await rpc(n, 'whoami')).pending).toBe('T흐름A');
    const list = await rpc(sec, 'list_signups', { p_club: A });
    expect(names(list)).toEqual(['다른이름', '박번호없음']);
    const id = (x: string) => list.find((s: any) => s.name === x).id;
    await expect(rpc(bPres, 'decide_signup', { p_request: id('박번호없음'), p_approve: true })).rejects.toThrow(/권한/);
    const target = await one(`select id from public.people where name='박번호없음'`);
    await rpc(sec, 'decide_signup', { p_request: id('박번호없음'), p_approve: true, p_person: target });
    await rpc(sec, 'decide_signup', { p_request: id('다른이름'), p_approve: false });
    expect((await rpc(n, 'whoami')).person_id).toBe(target);
    expect((await rpc(w, 'whoami')).person_id).toBeNull();
  });
  it('취소한 초대 링크는 쓸 수 없다', async () => {
    const old = await rpc(sec, 'create_invite', { p_club: A }); await rpc(sec, 'revoke_invites', { p_club: A });
    expect((await anon().rpc('invite_info', { p_token: old })).data).toBeNull();
  });
  it('문자 인증 없이 번호만 적어 가입할 수 없다', async () => {
    const r = await anon().auth.signUp({ phone: '821000002250', password: 'only-for-local-tests-1' });
    expect(r.data.session ?? null).toBeNull();
  });
});

describe('클럽을 옮기거나 회기가 바뀔 때', () => {
  it('클럽을 옮긴 회원의 이전 직책 기록이 남는다', async () => {
    const m = await member(A, '최이동', '01000002231');
    await rpc(sec, 'save_position', { p_club: A, p_term: term, p_person: m.id, p_title: '재무' });
    await rpc(sec, 'withdraw_member', { p_club: A, p_person: m.id });
    expect(await rpc(m, 'search_members')).toEqual([]);                 // 옮기기 전에는 아무도 못 본다
    expect(await rpc(sec, 'member_card', { p_person: m.id })).toBeNull(); // 이전 클럽 명단에서 바로 빠진다
    await rpc(bPres, 'import_members', { p_club: B, p_rows: [{ name: '최이동', phone: m.phone, titles: '이사' }] });
    const token = await rpc(bPres, 'create_invite', { p_club: B });
    expect(await rpc(m, 'join_club', { p_token: token, p_name: '최이동', p_agree: true })).toBe('joined');
    const card = await rpc(bPres, 'member_card', { p_person: m.id });
    expect(card.positions.map((p: any) => `${p.club} ${p.title}`).sort()).toEqual(['T흐름A 재무', 'T흐름B 이사']);
    expect((await search(bPres, '최이동')).length).toBe(1);
    expect(names(await rpc(pres, 'club_org', { p_club: A, p_term: term }))).toContain('최이동'); // 이전 클럽 연혁
  });
  it('새 회기 임원을 넣어도 지난 회기 명단이 그대로다', async () => {
    await sql(`insert into public.terms(starts_on) values ('2024-07-01'),('2025-07-01') on conflict do nothing`);
    const t25 = await one(`select id from public.terms where starts_on='2025-07-01'`);
    await rpc(sec, 'save_position', { p_club: A, p_term: t25, p_person: pres.id, p_title: '총무' });
    await sql(`insert into public.positions(term_id,person_name,club_id,title) values ($1,'옛임원',$2,'회장')`, [t25, A]);
    const before = await rpc(sec, 'club_org', { p_club: A, p_term: t25 });
    await rpc(sec, 'save_position', { p_club: A, p_term: term, p_person: pres.id, p_title: '회장' });
    await rpc(sec, 'save_position', { p_club: A, p_term: term, p_person: sec.id, p_title: '총무' });
    expect(await rpc(sec, 'club_org', { p_club: A, p_term: t25 })).toEqual(before);
    expect(names(before)).toEqual(['옛임원', '하회장']);
  });
  it('회장이 가입하기 전에 다른 회원이 먼저 들어와도 막히지 않는다', async () => {
    const token = await one(`select app.create_club('T흐름C', '첫회장', '01000002261')`);
    const c = await one(`select id from public.clubs where name='T흐름C'`), m = await member(c, '먼저온이', '01000002262');
    await sql(`update public.memberships set joined_on='2020-01-01' where person_id=$1`, [m.id]);
    const u = { c: await login('01000002261') };
    expect(await rpc(u, 'join_club', { p_token: token, p_name: '첫회장', p_agree: true })).toBe('joined');
    expect((await rpc(u, 'admin_roster', { p_club: c })).length).toBe(2);
  });
  it('관리자가 아무도 없는 상태로 만들 수 없다', async () => {
    await expect(rpc(bPres, 'set_role', { p_club: B, p_person: bPres.id, p_role: 'president', p_on: false })).rejects.toThrow(/한 명은 남아야/);
    await expect(rpc(bPres, 'withdraw_member', { p_club: B, p_person: bPres.id })).rejects.toThrow(/한 명은 남아야/);
    await rpc(pres, 'set_role', { p_club: A, p_person: sec.id, p_role: 'secretary', p_on: false }); // 회장이 남아 있으면 된다
    await expect(rpc(sec, 'admin_roster', { p_club: A })).rejects.toThrow(/권한/);                    // 바로 끊긴다
    await rpc(pres, 'set_role', { p_club: A, p_person: sec.id, p_role: 'secretary', p_on: true });
  });
});

describe('퇴회와 삭제', () => {
  it('30일이 지나면 연락처는 사라지고 임원 기록의 이름만 남는다', async () => {
    const m = await member(A, '윤퇴회', '01000002241');
    await rpc(sec, 'save_position', { p_club: A, p_term: term, p_person: m.id, p_title: '감사' });
    await rpc(pres, 'withdraw_member', { p_club: A, p_person: m.id });
    await sql('select app.purge_withdrawn(30)');
    expect(await one('select count(*) from public.people where id=$1', [m.id])).toBe('1'); // 아직 되돌릴 수 있다
    await sql(`update public.memberships set withdrawn_at = now() - interval '31 days' where person_id=$1`, [m.id]);
    await sql('select app.purge_withdrawn(30)');
    expect(await one('select count(*) from public.people where phone=$1', [m.phone])).toBe('0');
    expect(await one('select count(*) from auth.users where phone=$1', ['82' + m.phone.slice(1)])).toBe('0');
    const o = (await rpc(pres, 'club_org', { p_club: A, p_term: term })).find((x: any) => x.name === '윤퇴회');
    expect(o).toMatchObject({ title: '감사', person_id: null, phone: null });
  });
  it('명단 내려받기는 기록이 남고 비공개 항목은 담기지 않는다', async () => {
    const raw = JSON.stringify(await rpc(pres, 'export_roster', { p_club: A }));
    expect(raw).toContain('하총무');
    expect(raw).not.toMatch(/집주소|1960/);
    expect((await rpc(pres, 'list_audit', { p_club: A }))[0]).toMatchObject({ who: '하회장', action: 'export_roster' });
  });
});
