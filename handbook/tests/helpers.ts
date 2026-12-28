import { config } from 'dotenv';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import pg from 'pg';
config({ path: '.env.local', quiet: true });

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
if (!/127\.0\.0\.1|localhost/.test(url ?? '')) throw new Error('테스트는 개발용 DB에서만 돌린다');
export const service = createClient(url, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
export const anon = () => createClient(url, key, { auth: { persistSession: false } });
export const db = new pg.Pool({ connectionString: process.env.DB_URL });
export const sql = async (q: string, v: unknown[] = []) => (await db.query(q, v)).rows;
export const one = async (q: string, v: unknown[] = []) => Object.values((await sql(q, v))[0])[0] as string;

const PW = 'only-for-local-tests-1';
export type User = { c: SupabaseClient; id: string; phone: string; name: string };

/** 문자 인증을 마친 것과 같은 상태의 로그인 */
export async function login(phone: string) {
  const intl = '82' + phone.slice(1);
  const { error } = await service.auth.admin.createUser({ phone: intl, password: PW, phone_confirm: true });
  if (error) throw error;
  const c = anon();
  const r = await c.auth.signInWithPassword({ phone: intl, password: PW });
  if (r.error) throw r.error;
  return c;
}
export const newClub = (name: string) => one('insert into public.clubs(name) values ($1) returning id', [name]);
export async function member(club: string, name: string, phone: string, opt: { role?: string; joined?: boolean; extra?: Record<string, string> } = {}): Promise<User> {
  const id = await one('insert into public.people(name, phone, company, industry, home_address, birth_date, email) values ($1,$2,$3,$4,$5,$6,$7) returning id',
    [name, phone, `${name}상사`, '제조', `${name}의 집주소`, '1960-05-17', `mail${phone.slice(-2)}@example.com`]);
  await sql('insert into public.memberships(person_id, club_id, joined_on) values ($1,$2,$3)', [id, club, '2010-03-01']);
  if (opt.joined === false) return { c: anon(), id, phone, name };
  const c = await login(phone);
  await sql('insert into public.accounts(user_id, person_id) values ((select id from auth.users where phone = $1), $2)', ['82' + phone.slice(1), id]);
  if (opt.role) await sql('insert into public.club_roles(club_id, person_id, role) values ($1,$2,$3)', [club, id, opt.role]);
  return { c, id, phone, name };
}
export const scope = (u: User, item: string, s: string) => sql(
  'insert into public.privacy_settings(person_id,item,scope) values ($1,$2,$3) on conflict (person_id,item) do update set scope = excluded.scope', [u.id, item, s]);
export async function link(a: string, b: string, items = ['name', 'photo', 'phone', 'business', 'officers']) {
  const id = await one(`insert into public.club_links(from_club,to_club,kind,status) values ($1,$2,'sister','connected') returning id`, [a, b]);
  for (const club of [a, b]) for (const item of items) await sql('insert into public.club_link_shares(club_id,link_id,item) values ($1,$2,$3)', [club, id, item]);
  return id;
}
export const rpc = async (u: { c: SupabaseClient }, fn: string, args = {}) => {
  const { data, error } = await u.c.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data;
};
export const search = (u: User, q: string, s = 'club') => rpc(u, 'search_members', { p_q: q, p_scope: s });
export const clean = async (prefix: string) => {
  await sql(`delete from public.clubs where name like $1`, [prefix + '%']);
  await sql(`delete from public.people p where not exists (select 1 from public.memberships m where m.person_id = p.id)`);
  await sql(`delete from auth.users u where phone like '821000002%' and not exists (select 1 from public.accounts a where a.user_id = u.id)`);
};
