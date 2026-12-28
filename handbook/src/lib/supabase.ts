import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';

/** 지금 로그인한 회원의 권한으로만 움직이는 연결 */
export const db = cache(async () => {
  const jar = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (list) => { try { list.forEach((c) => jar.set(c.name, c.value, c.options)); } catch { /* 화면을 그리는 중에는 proxy가 대신 저장한다 */ } },
    },
  });
});

/** 비공개 사진 보관함과 앱 알림 발송 전용. 권한 확인을 마친 뒤에만 쓴다. */
export const vault = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
export const photos = () => vault().storage.from('photos');
/** 바꾸거나 지운 사진, 삭제된 회원의 사진 파일을 보관함에서도 지운다 */
export async function emptyTrash() {
  const { data } = await vault().rpc('photo_trash_list');
  if (data?.length && !(await photos().remove(data as string[])).error) await vault().rpc('photo_trash_done', { p_paths: data });
}

export async function call<T = any>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await (await db()).rpc(fn, args);
  if (error) throw new AppError(/[가-힣]/.test(error.message) ? error.message : '처리하지 못했습니다. 잠시 뒤에 다시 해 주세요.', error);
  return data as T;
}
export class AppError extends Error { constructor(m: string, cause?: unknown) { super(m, { cause }); } }

export type Role = 'president' | 'secretary' | 'treasurer';
export type Me = { person_id: string | null; name: string | null; clubs: { id: string; name: string; roles: Role[] }[]; pending: string | null; has_links: boolean };
export const whoami = cache(() => call<Me>('whoami'));

export async function myClub() {
  const me = await whoami();
  const club = me.clubs[0];
  if (!club) redirect('/');
  return { me, club, admin: club.roles.some((r) => r !== 'treasurer'), president: club.roles.includes('president') };
}
export async function adminClub() {
  const x = await myClub();
  if (!x.admin) redirect('/');
  return x;
}

/** 회비는 회장, 총무, 재무가 보고 회장과 재무만 적는다 */
export async function duesClub() {
  const x = await myClub();
  if (!x.club.roles.length) redirect('/');
  return { ...x, edit: x.club.roles.some((r) => r !== 'secretary') };
}

export type Result = { ok?: string; error?: string } | null;
/** 서버에서 한 일의 결과를 화면에 보여줄 말로 바꾼다 */
export async function attempt(work: () => Promise<string | void>): Promise<Result> {
  try { return { ok: (await work()) || '저장했습니다.' }; }
  catch (e) { if (e instanceof AppError) return { error: e.message }; throw e; }
}
