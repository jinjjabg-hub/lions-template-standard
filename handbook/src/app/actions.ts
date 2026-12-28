'use server';
import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import sharp from 'sharp';
import { AppError, adminClub, attempt, call, db, emptyTrash, photos, whoami, type Result } from '@/lib/supabase';
import { readTable } from '@/lib/excel';
import { preview, type Preview } from '@/lib/roster';
import { isMobile, toIntl } from '@/lib/text';

const s = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
const pick = (fd: FormData, keys: string[]) => Object.fromEntries(keys.filter((k) => fd.has(k)).map((k) => [k, s(fd, k)]));

// 로그인 -----------------------------------------------------------------
export type OtpState = { step: 'phone' | 'code'; phone?: string; error?: string; ok?: string };
export async function otp(prev: OtpState, fd: FormData): Promise<OtpState> {
  const sb = await db(), token = s(fd, 'token');
  if (s(fd, 'back')) return { step: 'phone', phone: prev.phone };
  if (prev.step === 'phone' || s(fd, 'again')) {
    const phone = prev.step === 'phone' ? s(fd, 'phone') : prev.phone!;
    if (!isMobile(phone)) return { step: 'phone', phone, error: '휴대폰 번호를 다시 확인해 주세요.' };
    // 초대 링크 없이 온 사람은 새로 가입할 수 없다. 가입한 번호인지 아닌지는 알려주지 않는다.
    const { error } = await sb.auth.signInWithOtp({ phone: toIntl(phone), options: { shouldCreateUser: !!token && !!(await call('invite_info', { p_token: token })) } });
    if (error && error.code !== 'otp_disabled' && !/not allowed|not found/i.test(error.message)) {
      return { step: prev.step, phone, error: error.status === 429 ? '너무 자주 요청했습니다. 1분 뒤에 다시 해 주세요.' : '문자를 보내지 못했습니다. 잠시 뒤에 다시 해 주세요.' };
    }
    return { step: 'code', phone, ok: s(fd, 'again') ? '다시 보냈습니다.' : undefined };
  }
  const { error } = await sb.auth.verifyOtp({ phone: toIntl(prev.phone!), token: s(fd, 'code').replace(/\D/g, ''), type: 'sms' });
  if (error) return { ...prev, ok: undefined, error: '숫자가 다르거나 시간이 지났습니다. 다시 확인해 주세요.' };
  redirect(token ? `/join/${encodeURIComponent(token)}` : '/');
}
export async function join(_: Result, fd: FormData): Promise<Result> {
  const r = await attempt(() => call('join_club', { p_token: s(fd, 'token'), p_name: s(fd, 'name'), p_agree: fd.get('agree') === 'on' }));
  if (r?.ok) redirect(r.ok === 'joined' ? '/me?welcome=1' : '/');
  return r;
}
export async function logout() { await (await db()).auth.signOut({ scope: 'local' }); redirect('/login'); }

// 내 정보 ----------------------------------------------------------------
const PROFILE = ['name_hanja', 'name_en', 'email', 'birth_date', 'home_address', 'home_phone', 'company', 'industry', 'work_address', 'work_phone', 'work_fax'];
export async function saveProfile(_: Result, fd: FormData) {
  return attempt(async () => {
    const d: Record<string, string> = pick(fd, PROFILE);
    if (fd.has('birth_date')) d.birth_lunar = String(fd.get('birth_lunar') === 'on');
    await call('update_my_profile', { d }); revalidatePath('/me');
  });
}
export async function savePhoto(_: Result, fd: FormData) {
  return attempt(async () => {
    const me = await whoami(), file = fd.get('photo');
    if (!me.person_id) throw new AppError('로그인이 필요합니다.');
    if (s(fd, 'remove')) { await call('set_my_photo', { p_path: null }); await emptyTrash(); revalidatePath('/me'); return '사진을 지웠습니다.'; }
    if (!(file instanceof File) || !file.size) throw new AppError('사진을 골라 주세요.');
    let img: Buffer;
    // 크기를 줄이면서 사진 속 위치 정보도 지운다
    try { img = await sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 80_000_000 }).rotate().resize(480, 480, { fit: 'cover', position: 'attention' }).webp({ quality: 80 }).toBuffer(); }
    catch { throw new AppError('이 사진은 열 수 없습니다. JPG나 PNG 사진을 골라 주세요.'); }
    const path = `${me.person_id}/${randomUUID()}.webp`;
    const { error } = await photos().upload(path, img, { contentType: 'image/webp' });
    if (error) throw new AppError('사진을 올리지 못했습니다. 잠시 뒤에 다시 해 주세요.', error);
    await call('set_my_photo', { p_path: path }); await emptyTrash(); revalidatePath('/me');
    return '사진을 바꿨습니다.';
  });
}
export async function savePrivacy(_: Result, fd: FormData) {
  return attempt(async () => { await call('set_my_privacy', { p_item: s(fd, 'item'), p_scope: s(fd, 'scope'), p_agree: false }); revalidatePath('/me'); });
}
export async function saveSpouse(_: Result, fd: FormData) {
  return attempt(async () => { await call('save_my_spouse', { p_name: s(fd, 'spouse_name'), p_phone: s(fd, 'spouse_phone'), p_consented: fd.get('consented') === 'on' }); revalidatePath('/me'); });
}
export async function saveNote(_: Result, fd: FormData) {
  return attempt(async () => {
    const author_id = (await whoami()).person_id, person_id = s(fd, 'person_id'), body = s(fd, 'body').slice(0, 2000), t = (await db()).from('private_notes');
    const { error } = body ? await t.upsert({ author_id, person_id, body, updated_at: new Date().toISOString() }) : await t.delete().match({ author_id, person_id });
    if (error) throw new AppError('메모를 저장하지 못했습니다.', error);
  });
}

// 관리자 -----------------------------------------------------------------
export async function saveMember(_: Result, fd: FormData): Promise<Result> {
  const { club } = await adminClub(), id = s(fd, 'person_id') || null;
  let saved = '';
  const r = await attempt(async () => {
    const d: Record<string, string> = pick(fd, ['name', 'phone', 'member_type', 'status', 'joined_on', 'sponsor_name', 'paper_consent_on', ...PROFILE]);
    if (fd.has('birth_date')) d.birth_lunar = String(fd.get('birth_lunar') === 'on');
    saved = await call('admin_save_member', { p_club: club.id, p_person: id, d }); revalidatePath('/admin/members');
  });
  if (r?.ok && !id) redirect(`/admin/members/${saved}`);
  return r;
}
export async function memberAction(_: Result, fd: FormData): Promise<Result> {
  const { club } = await adminClub(), fn = s(fd, 'fn');
  if (!['withdraw_member', 'restore_member', 'erase_now', 'unlink_account'].includes(fn)) return { error: '알 수 없는 요청입니다.' };
  const r = await attempt(async () => { await call(fn, { p_club: club.id, p_person: s(fd, 'person_id') }); if (fn === 'erase_now') await emptyTrash(); revalidatePath('/admin', 'layout'); return '처리했습니다.'; });
  if (r?.ok && fn === 'withdraw_member') redirect('/admin/members');
  return r;
}
export type ImportState = { rows?: Preview[]; unknown?: string[]; error?: string; ok?: string } | null;
export async function readRoster(_: ImportState, fd: FormData): Promise<ImportState> {
  const { club } = await adminClub(), file = fd.get('file');
  if (!(file instanceof File) || !file.size) return { error: '엑셀 파일을 골라 주세요.' };
  let table: string[][];
  try { table = await readTable(await file.arrayBuffer()); } catch { return { error: '엑셀 파일(.xlsx)만 읽을 수 있습니다. 예전 형식(.xls)이면 엑셀에서 .xlsx로 저장해 주세요.' }; }
  const now = await call<{ phone: string | null }[]>('admin_roster', { p_club: club.id });
  const r = preview(table, new Set(now.flatMap((x) => x.phone ?? [])));
  if (r.missing) return { error: '"이름" 칸을 찾지 못했습니다. 첫 줄에 이름, 휴대폰 같은 제목이 있는지 봐 주세요.' };
  if (r.rows.length > 1000) return { error: '한 번에 1,000명까지 올릴 수 있습니다. 파일을 나눠 주세요.' };
  return r.rows.length ? r : { error: '회원이 한 명도 없습니다.' };
}
export async function commitRoster(_: Result, fd: FormData): Promise<Result> {
  const { club } = await adminClub();
  return attempt(async () => {
    const r = await call<{ added: number; skipped: number }>('import_members', { p_club: club.id, p_rows: JSON.parse(s(fd, 'rows')) });
    revalidatePath('/', 'layout');
    return `${r.added}명을 명단에 넣었습니다.${r.skipped ? ` ${r.skipped}명은 겹쳐서 뺐습니다.` : ''}`;
  });
}
export type InviteState = { token?: string; error?: string; ok?: string } | null;
export async function makeInvite(_: InviteState, fd: FormData): Promise<InviteState> {
  const { club } = await adminClub(); let token = '';
  const r = await attempt(async () => { if (s(fd, 'close')) { await call('revoke_invites', { p_club: club.id }); return '초대 링크를 닫았습니다.'; } token = await call('create_invite', { p_club: club.id, p_days: 7 }); });
  revalidatePath('/admin/signup');
  return token ? { token } : r;
}
export async function decide(_: Result, fd: FormData) {
  await adminClub();
  return attempt(async () => { await call('decide_signup', { p_request: s(fd, 'id'), p_approve: s(fd, 'do') === 'yes', p_person: s(fd, 'person_id') || null }); revalidatePath('/admin', 'layout'); return '처리했습니다.'; });
}
export async function savePosition(_: Result, fd: FormData) {
  const { club } = await adminClub();
  return attempt(async () => { await call('save_position', { p_club: club.id, p_term: s(fd, 'term'), p_person: s(fd, 'person_id') || null, p_title: s(fd, 'title'), p_committee: s(fd, 'committee') }); revalidatePath('/', 'layout'); });
}
export async function removePosition(_: Result, fd: FormData) {
  await adminClub();
  return attempt(async () => { await call('remove_position', { p_position: s(fd, 'id') }); revalidatePath('/', 'layout'); });
}
export async function setRole(_: Result, fd: FormData) {
  const { club } = await adminClub();
  return attempt(async () => { await call('set_role', { p_club: club.id, p_person: s(fd, 'person_id') || null, p_role: s(fd, 'role'), p_on: s(fd, 'on') === '1' }); revalidatePath('/', 'layout'); });
}
export async function saveClub(_: Result, fd: FormData) {
  const { club } = await adminClub();
  return attempt(async () => { await call('save_club_info', { p_club: club.id, d: pick(fd, ['club_no', 'founded_on', 'office_address', 'office_phone', 'office_fax', 'office_email', 'meeting_note', 'dues_account']) }); revalidatePath('/club'); });
}
export async function saveDoc(_: Result, fd: FormData): Promise<Result> {
  const { club } = await adminClub(), id = s(fd, 'id'), t = (await db()).from('club_documents');
  const r = await attempt(async () => {
    if (!s(fd, 'title') || !s(fd, 'body')) throw new AppError('제목과 내용을 적어 주세요.');
    const row = { club_id: club.id, category: s(fd, 'category') || '기타', title: s(fd, 'title'), body: s(fd, 'body'), sort: Number(s(fd, 'sort')) || 100, updated_at: new Date().toISOString() };
    const { error } = id ? await t.update(row).eq('id', id) : await t.insert(row);
    if (error) throw new AppError('저장하지 못했습니다.', error);
    revalidatePath('/club', 'layout');
  });
  if (r?.ok && !id) redirect('/admin/docs');
  return r;
}
export async function deleteDoc(_: Result, fd: FormData): Promise<Result> {
  await adminClub();
  const { error } = await (await db()).from('club_documents').delete().eq('id', s(fd, 'id'));
  if (error) return { error: '지우지 못했습니다.' };
  revalidatePath('/club', 'layout'); redirect('/admin/docs');
}
