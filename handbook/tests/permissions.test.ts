import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anon, clean, db, link, login, member, newClub, one, rpc, scope, search, service, sql, type User } from './helpers';

let A: string, B: string, C: string, D: string, ab: string, bc: string;
let a1: User, aSec: User, aTre: User, b1: User, b2: User, bPres: User, bOff: User, c1: User, d1: User;
const has = (list: any[], u: User) => list.some((x) => x.person_id === u.id);
const denied = (p: Promise<unknown>) => expect(p).rejects.toThrow(/권한이 없습니다|우리 클럽 회원이 아닙니다|permission denied/);

beforeAll(async () => {
  await clean('T권한');
  [A, B, C, D] = [await newClub('T권한A'), await newClub('T권한B'), await newClub('T권한C'), await newClub('T권한D')];
  aSec = await member(A, '가총무', '01000002001', { role: 'secretary' });
  a1 = await member(A, '가회원', '01000002002');
  aTre = await member(A, '가재무', '01000002003', { role: 'treasurer' });
  bPres = await member(B, '나회장', '01000002011', { role: 'president' });
  b1 = await member(B, '나공개', '01000002012');
  b2 = await member(B, '나보통', '01000002013');
  bOff = await member(B, '나미가입', '01000002014', { joined: false });
  c1 = await member(C, '다회원', '01000002021', { role: 'president' });
  d1 = await member(D, '라회원', '01000002031', { role: 'president' });
  ab = await link(A, B); bc = await link(B, C);
  for (const i of ['name', 'phone', 'business', 'photo']) { await scope(b1, i, 'linked'); await scope(c1, i, 'linked'); await scope(a1, i, 'linked'); }
}, 60000);
afterAll(async () => { await clean('T권한'); await db.end(); });

describe('클럽 연결', () => {
  it('A 회원이 B 회원을 찾고, C 회원은 찾을 수 없다', async () => {
    const r = await search(a1, '', 'linked');
    expect(has(r, b1)).toBe(true);
    expect(has(r, c1)).toBe(false);
    expect(await rpc(a1, 'member_card', { p_person: c1.id })).toBeNull();
    expect(has(await search(b1, '', 'linked'), c1)).toBe(true); // B는 C와 직접 연결
    expect(has(await search(a1, '', 'district'), c1)).toBe(false);
  });
  it('연결만으로는 회원의 공개 범위가 넓어지지 않고, 가입 전 회원은 다른 클럽에 보이지 않는다', async () => {
    const raw = JSON.stringify(await search(a1, '', 'linked'));
    expect(raw).not.toContain('나보통');
    expect(raw).not.toContain('나미가입');
    expect(await rpc(a1, 'member_card', { p_person: b2.id })).toBeNull();
    expect(await rpc(a1, 'member_card', { p_person: bOff.id })).toBeNull();
  });
  it('번호를 "우리 클럽"까지만 공개하면 A의 서버 응답에 번호가 없다', async () => {
    expect((await rpc(a1, 'member_card', { p_person: b1.id })).phone).toBe(b1.phone);
    await scope(b1, 'phone', 'club');
    const raw = JSON.stringify([await search(a1, '', 'linked'), await rpc(a1, 'member_card', { p_person: b1.id }), await rpc(aSec, 'member_card', { p_person: b1.id })]);
    expect(raw).toContain('나공개');
    expect(raw).not.toContain(b1.phone);
    expect(raw).not.toContain('"phone":"01000002012"');
    expect((await rpc(b2, 'member_card', { p_person: b1.id })).phone).toBe(b1.phone);
    await scope(b1, 'phone', 'linked');
  });
  it('B 클럽이 사업장을 안 보여주기로 하면 회원이 공개했어도 A에게 없다', async () => {
    expect((await rpc(a1, 'member_card', { p_person: b1.id })).company).toBe('나공개상사');
    await sql(`delete from public.club_link_shares where club_id=$1 and link_id=$2 and item='business'`, [B, ab]);
    const raw = JSON.stringify([await search(a1, '', 'linked'), await rpc(a1, 'member_card', { p_person: b1.id }), await search(a1, '상사', 'linked'),
      await rpc(a1, 'list_industries', { p_scope: 'linked' })]);
    expect(raw).not.toContain('나공개상사');
    expect(raw).not.toContain('제조');
    await sql(`insert into public.club_link_shares(club_id,link_id,item) values ($1,$2,'business')`, [B, ab]);
  });
  it('연결 클럽 임원은 본인이 동의한 사람만 보인다', async () => {
    const term = await one('select app.current_term()');
    await sql(`insert into public.positions(term_id,person_id,person_name,club_id,title) values ($1,$2,'나회장',$3,'회장'),($1,$4,'나공개',$3,'총무')`, [term, bPres.id, B, b1.id]);
    await rpc(b1, 'set_officer_visible', { p_position: await one('select id from public.positions where person_id=$1', [b1.id]), p_show: true });
    const seen = (await rpc(a1, 'club_org', { p_club: B, p_term: term })).map((x: any) => x.name);
    expect(seen).toEqual(['나공개']);
    expect(await rpc(c1, 'club_org', { p_club: A, p_term: term })).toEqual([]);
  });
  it('해제하면 검색, 카드, 직접 입력한 주소, 조직, 사진, 메모가 바로 막힌다', async () => {
    await sql(`update public.people set photo_path = id || '/x.webp' where id=$1`, [b1.id]);
    await a1.c.from('private_notes').insert({ author_id: a1.id, person_id: b1.id, body: '행사에서 만남' });
    expect(await rpc(a1, 'photo_path', { p_person: b1.id })).toContain('x.webp');
    const term = await one('select app.current_term()');
    await sql(`update public.club_links set status='ended', ended_at=now() where id=$1`, [ab]);
    expect(await search(a1, '', 'linked')).toEqual([]);
    expect(await rpc(a1, 'member_card', { p_person: b1.id })).toBeNull();
    expect(await rpc(a1, 'photo_path', { p_person: b1.id })).toBeNull();
    expect(await rpc(a1, 'club_org', { p_club: B, p_term: term })).toEqual([]);
    expect((await a1.c.from('private_notes').select('*')).data).toEqual([]);
    await sql(`update public.club_links set status='connected', ended_at=null where id=$1`, [ab]);
    expect((await a1.c.from('private_notes').select('*')).data).toHaveLength(1);
  });
  it('A 총무가 B 회원 정보를 고치거나 내려받을 수 없다', async () => {
    await denied(rpc(aSec, 'admin_save_member', { p_club: B, p_person: b1.id, d: { name: '바꿈' } }));
    await denied(rpc(aSec, 'admin_save_member', { p_club: A, p_person: b1.id, d: { name: '바꿈' } })); // 우리 클럽 번호로 속여도
    await denied(rpc(aSec, 'admin_open_member', { p_club: A, p_person: b1.id }));
    await denied(rpc(aSec, 'export_roster', { p_club: B }));
    await denied(rpc(aSec, 'admin_roster', { p_club: B }));
    await denied(rpc(aSec, 'withdraw_member', { p_club: A, p_person: b1.id }));
    await denied(rpc(aSec, 'save_position', { p_club: A, p_term: await one('select app.current_term()'), p_person: b1.id, p_title: '총무' }));
    expect(JSON.stringify(await rpc(aSec, 'export_roster', { p_club: A }))).not.toContain('나공개');
  });
  it('지구: 같은 지구여도 본인과 클럽이 모두 열어야 보인다', async () => {
    const dist = await one(`insert into public.districts(name) values ('T지구') returning id`);
    const reg = await one(`insert into public.regions(district_id,name) values ($1,'T지역') returning id`, [dist]);
    const zone = await one(`insert into public.zones(region_id,name) values ($1,'T지대') returning id`, [reg]);
    await sql('update public.clubs set zone_id=$1 where id = any($2)', [zone, [A, D]]);
    await scope(d1, 'name', 'district');
    expect(has(await search(a1, '', 'district'), d1)).toBe(false);
    await sql(`insert into public.club_link_shares(club_id,district_id,item) values ($1,$2,'name')`, [D, dist]);
    const r = await search(a1, '', 'district');
    expect(has(r, d1)).toBe(true);
    expect(JSON.stringify(r)).not.toContain(d1.phone);
    await sql('update public.clubs set zone_id=null where id = any($1)', [[A, D]]);
    await sql('delete from public.club_link_shares where district_id=$1', [dist]);
    await sql('delete from public.zones where id=$1', [zone]); await sql('delete from public.regions where id=$1', [reg]); await sql('delete from public.districts where id=$1', [dist]);
  });
});

describe('우리 클럽 안에서', () => {
  it('회비와 메모는 볼 수 없는 사람의 응답에 없다', async () => {
    const term = await one('select app.current_term()');
    const ch = await one(`insert into public.dues_charges(club_id,person_id,person_name,term_id,title,amount) values ($1,$2,'가총무',$3,'연회비',500000) returning id`, [A, aSec.id, term]);
    await sql(`insert into public.dues_payments(charge_id,amount,paid_on) values ($1,100000,current_date)`, [ch]);
    await sql(`insert into public.dues_charges(club_id,person_id,person_name,term_id,title,amount) values ($1,$2,'가회원',$3,'연회비',500000)`, [A, a1.id, term]);
    const see = async (u: User) => [(await u.c.from('dues_charges').select('*')).data!.length, (await u.c.from('dues_payments').select('*')).data!.length];
    expect(await see(a1)).toEqual([1, 0]);   // 내 것만
    expect(await see(aTre)).toEqual([2, 1]); // 재무
    expect(await see(aSec)).toEqual([2, 1]);
    expect(await see(bPres)).toEqual([0, 0]); // 연결 클럽 회장
    await sql(`insert into public.private_notes values ($1,$2,'몰래 쓴 메모',now()) on conflict do nothing`, [a1.id, aSec.id]);
    for (const u of [aSec, aTre, bPres]) {
      expect((await u.c.from('private_notes').select('*')).data).toEqual([]);
      expect(JSON.stringify([await rpc(u, 'member_card', { p_person: aSec.id }), await rpc(u, 'member_card', { p_person: a1.id })])).not.toMatch(/몰래|연회비|500000/);
    }
    expect((await aSec.c.from('private_notes').insert({ author_id: a1.id, person_id: aTre.id, body: 'x' })).error).toBeTruthy();
  });
  it('휴대폰 끝 4자리로 찾아도 번호를 공개하지 않은 회원은 나오지 않는다', async () => {
    expect(has(await search(aTre, '2002'), a1)).toBe(true);
    await scope(a1, 'phone', 'private');
    for (const q of ['2002', '01000002002', '0002002']) for (const u of [aTre, aSec]) expect(await search(u, q)).toEqual([]);
    expect(JSON.stringify([await search(aTre, ''), await rpc(aTre, 'member_card', { p_person: a1.id })])).not.toContain(a1.phone);
    expect((await rpc(aSec, 'member_card', { p_person: a1.id })).admin_phone).toBe(a1.phone); // 총무만
    await scope(a1, 'phone', 'linked');
    expect(await search(aTre, '200')).toEqual([]); // 네 자리 미만은 찾지 않는다
  });
  it('번호 검색은 1분에 20번까지만 된다', async () => {
    await sql('delete from app.phone_searches where person_id=$1', [b2.id]);
    for (let i = 0; i < 20; i++) await search(b2, String(1000 + i));
    await expect(search(b2, '9999')).rejects.toThrow(/너무 많이/);
  });
  it('이름, 초성, 업종으로 찾는다', async () => {
    for (const q of ['가회', 'ㄱㅎㅇ', '가회원상사']) expect(has(await search(aSec, q), a1), q).toBe(true);
    expect((await search(aSec, '%')).length).toBe(0);
    expect((await rpc(aSec, 'search_members', { p_industry: '제조' })).length).toBe(3);
  });
  it('집 주소는 처음부터 비공개이고 생일은 월·일만 보인다', async () => {
    const card = await rpc(aTre, 'member_card', { p_person: a1.id });
    expect(card.birthday).toBe('05-17');
    expect(JSON.stringify(card)).not.toMatch(/1960|집주소|home/);
  });
  it('가입 전 회원은 이름과 직책만, 종이 동의서가 있으면 번호까지 보인다', async () => {
    let raw = JSON.stringify([await rpc(b2, 'member_card', { p_person: bOff.id }), await search(b2, '나미가입')]);
    expect(raw).toContain('나미가입');
    expect(raw).not.toMatch(new RegExp(`${bOff.phone}|상사|05-17|2010`));
    await rpc(bPres, 'admin_save_member', { p_club: B, p_person: bOff.id, d: { paper_consent_on: '2026-12-01' } });
    const card = await rpc(b2, 'member_card', { p_person: bOff.id });
    expect(card.phone).toBe(bOff.phone);
    expect(JSON.stringify(card)).not.toMatch(/상사|05-17/);
    expect(await rpc(a1, 'member_card', { p_person: bOff.id })).toBeNull();
  });
  it('관리자가 자세히 열면 기록이 남고 본인이 볼 수 있다', async () => {
    expect((await rpc(aSec, 'admin_open_member', { p_club: A, p_person: a1.id })).home_address).toBe('가회원의 집주소');
    expect((await rpc(a1, 'my_profile')).viewed[0]).toMatchObject({ who: '가총무', action: 'view_private' });
  });
  it('일반 회원과 재무는 관리 기능을 쓸 수 없다', async () => {
    for (const u of [a1, aTre]) for (const [fn, x] of [['admin_roster', {}], ['export_roster', {}], ['create_invite', {}], ['list_audit', {}], ['list_signups', {}],
      ['import_members', { p_rows: [] }], ['save_club_info', { d: {} }], ['admin_open_member', { p_person: aSec.id }], ['erase_now', { p_person: aSec.id }]] as const) await denied(rpc(u, fn, { p_club: A, ...x }));
    await denied(rpc(aSec, 'set_role', { p_club: A, p_person: aSec.id, p_role: 'president', p_on: true })); // 관리자 지정은 회장만
  });
  it('다른 클럽에 공개하려면 따로 동의해야 한다', async () => {
    await expect(rpc(b2, 'set_my_privacy', { p_item: 'email', p_scope: 'linked' })).rejects.toThrow(/동의/);
    await rpc(b2, 'set_my_privacy', { p_item: 'email', p_scope: 'linked', p_agree: true });
    await expect(rpc(b2, 'set_my_privacy', { p_item: 'name', p_scope: 'private' })).rejects.toThrow();
    await expect(rpc(b2, 'save_my_spouse', { p_name: '아무개', p_phone: '', p_consented: false })).rejects.toThrow(/동의/);
  });
});

describe('표를 직접 읽거나 로그인 없이 접근하기', () => {
  it('회원 자료 표는 회장이라도 직접 읽거나 쓸 수 없다', async () => {
    for (const t of ['people', 'memberships', 'accounts', 'positions', 'club_roles', 'privacy_settings', 'spouses', 'clubs', 'club_links', 'club_link_shares', 'audit_logs', 'consents', 'invitations', 'signup_requests']) {
      const r = await bPres.c.from(t).select('*');
      expect(r.error?.code, t).toBe('42501');
      expect((await bPres.c.from(t).delete().not('ctid', 'is', null)).error, t).toBeTruthy();
    }
    expect((await bPres.c.from('dues_charges').insert({})).error).toBeTruthy();
  });
  it('로그인하지 않으면 초대 링크 확인 말고는 아무것도 열리지 않는다', async () => {
    const c = anon();
    const open = await sql(`select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','app') and has_function_privilege('anon', p.oid, 'execute')`);
    expect(open.map((x) => x.proname)).toEqual(['invite_info']);
    expect(await sql(`select table_name from information_schema.role_table_grants where grantee='anon' and table_schema in ('public','app')`)).toEqual([]);
    expect(await sql(`select tablename from pg_tables where schemaname in ('public','app') and not rowsecurity`)).toEqual([]);
    expect((await c.rpc('search_members', {})).error).toBeTruthy();
  });
  it('사진 저장소는 회원도 직접 열 수 없다', async () => {
    const path = `${b1.id}/x.webp`;
    await service.storage.from('photos').upload(path, new Blob([new Uint8Array([1])], { type: 'image/webp' }), { upsert: true });
    for (const c of [anon(), b1.c, bPres.c]) {
      expect((await c.storage.from('photos').download(path)).error).toBeTruthy();
      expect((await c.storage.from('photos').createSignedUrl(path, 60)).error).toBeTruthy();
      expect((await c.storage.from('photos').list(b1.id)).data ?? []).toEqual([]);
    }
    expect((await fetch(service.storage.from('photos').getPublicUrl(path).data.publicUrl)).ok).toBe(false);
    await service.storage.from('photos').remove([path]);
  });
  it('가입만 하고 클럽이 없는 사람은 아무도 볼 수 없다', async () => {
    const c = { c: await login('01000002099') };
    expect(await rpc(c, 'search_members')).toEqual([]);
    expect(await rpc(c, 'member_card', { p_person: a1.id })).toBeNull();
    expect(await rpc(c, 'club_info', { p_club: A })).toBeNull();
    await denied(rpc(c, 'admin_roster', { p_club: A }));
  });
});
