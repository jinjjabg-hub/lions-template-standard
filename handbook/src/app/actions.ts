'use server';
import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import sharp from 'sharp';
import { AppError, adminClub, attempt, call, db, duesClub, emptyTrash, photos, whoami, type Result } from '@/lib/supabase';
import { push } from '@/lib/push';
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
/** 줄여서 비공개 보관함에 넣고 경로를 돌려준다. 480px 정사각형. 사진 속 위치 정보도 지워진다. */
async function storePhoto(person: string, file: File) {
  let img: Buffer;
  try {
    const raw = await sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 80_000_000 }).rotate().toBuffer({ resolveWithObject: true });
    // 세로 사진은 얼굴이 위쪽에 있다. 위를 기준으로 잘라야 머리가 잘리지 않는다.
    img = await sharp(raw.data).resize(480, 480, { fit: 'cover', position: raw.info.height > raw.info.width ? 'top' : 'attention' }).flatten({ background: '#fff' }).webp({ quality: 80 }).toBuffer();
  } catch { throw new AppError('이 사진은 열 수 없습니다. JPG나 PNG 사진을 골라 주세요.'); }
  const path = `${person}/${randomUUID()}.webp`;
  const { error } = await photos().upload(path, img, { contentType: 'image/webp' });
  if (error) throw new AppError('사진을 올리지 못했습니다. 잠시 뒤에 다시 해 주세요.', error);
  return path;
}
export async function savePhoto(_: Result, fd: FormData) {
  return attempt(async () => {
    const me = await whoami(), file = fd.get('photo');
    if (!me.person_id) throw new AppError('로그인이 필요합니다.');
    if (s(fd, 'remove')) { await call('set_my_photo', { p_path: null }); await emptyTrash(); revalidatePath('/me'); return '사진을 지웠습니다.'; }
    if (!(file instanceof File) || !file.size) throw new AppError('사진을 골라 주세요.');
    const path = await storePhoto(me.person_id, file);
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
export async function saveSpousePhoto(_: Result, fd: FormData) {
  return attempt(async () => {
    const id = (await whoami()).person_id, file = fd.get('photo');
    if (!id) throw new AppError('로그인이 필요합니다.');
    if (s(fd, 'remove')) await call('set_my_spouse_photo', { p_path: null });
    else if (!(file instanceof File) || !file.size) throw new AppError('사진을 골라 주세요.');
    else if (fd.get('consented') !== 'on') throw new AppError('배우자 본인의 동의를 받은 뒤에 올릴 수 있습니다.');
    else await call('set_my_spouse_photo', { p_path: await storePhoto(id, file) });
    await emptyTrash(); revalidatePath('/me'); return s(fd, 'remove') ? '사진을 지웠습니다.' : '사진을 바꿨습니다.';
  });
}
/** 관리자가 회원 한 명의 사진이나 배우자 사진을 넣는다. 올리기 전에 이 클럽 회원인지 먼저 본다. */
export async function putPhoto(fd: FormData): Promise<Result> {
  const { club } = await adminClub(), id = s(fd, 'person_id'), spouse = s(fd, 'spouse'), agreed = fd.get('consented') === 'on', file = fd.get('photo');
  return attempt(async () => {
    if (!(file instanceof File) || !file.size) throw new AppError('사진을 골라 주세요.');
    if (!(await call<{ id: string }[]>('photo_targets', { p_club: club.id })).some((x) => x.id === id)) throw new AppError('우리 클럽 회원이 아닙니다.');
    if (spouse && !agreed) throw new AppError('배우자 본인의 동의를 받은 뒤에 저장할 수 있습니다.');
    const path = await storePhoto(id, file);
    if (spouse) await call('admin_set_spouse', { p_club: club.id, p_person: id, p_name: spouse, p_path: path, p_consented: agreed });
    else await call('admin_set_photo', { p_club: club.id, p_person: id, p_path: path });
    await emptyTrash();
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

// 행사와 소식 --------------------------------------------------------------
export async function answerEvent(_: Result, fd: FormData) {
  return attempt(async () => { await call('answer_event', { p_event: s(fd, 'id'), p_answer: s(fd, 'answer') }); revalidatePath('/', 'layout'); return s(fd, 'answer') === 'yes' ? '참석으로 알렸습니다.' : '불참으로 알렸습니다.'; });
}
export async function saveEvent(_: Result, fd: FormData): Promise<Result> {
  const { club } = await adminClub(), id = s(fd, 'id') || null;
  let saved = '', note = '';
  const r = await attempt(async () => {
    const when = s(fd, 'starts_at');
    saved = await call('save_event', { p_club: club.id, p_event: id, d: { ...pick(fd, ['title', 'place', 'body', 'answer_until']), starts_at: when && when.slice(0, 16) + ':00+09:00' } });
    if (!id && fd.get('push') === 'on') note = await push('event_new', saved).catch((e) => (e as Error).message);
    revalidatePath('/', 'layout');
  });
  if (r?.ok && !id) redirect(`/admin/events/${saved}${note ? '?note=' + encodeURIComponent(note) : ''}`);
  return r;
}
export async function eventAction(_: Result, fd: FormData): Promise<Result> {
  await adminClub();
  const id = s(fd, 'id'), act = s(fd, 'do');
  const r = await attempt(async () => {
    if (act === 'remind') { const m = await push('event_remind', id); revalidatePath('/admin/events/' + id); return m; }
    if (act === 'remove') await call('remove_event', { p_event: id });
    else await call('cancel_event', { p_event: id, p_on: act === 'cancel' });
    const m = act === 'cancel' ? await push('event_cancel', id).catch(() => '') : '';
    revalidatePath('/', 'layout');
    return act === 'cancel' ? `행사를 취소했습니다. ${m}` : '처리했습니다.';
  });
  if (r?.ok && act === 'remove') redirect('/events');
  return r;
}
export async function answerFor(_: Result, fd: FormData) {
  return attempt(async () => { await call('admin_answer', { p_event: s(fd, 'id'), p_person: s(fd, 'person_id'), p_answer: s(fd, 'answer') }); revalidatePath('/', 'layout'); });
}
export async function attend(event: string, persons: string[], on: boolean): Promise<Result> {
  return attempt(() => call('set_attendance', { p_event: event, p_persons: persons, p_on: on }));
}
export async function saveNotice(_: Result, fd: FormData): Promise<Result> {
  const { club } = await adminClub(), id = s(fd, 'id') || null;
  let saved = '', note = '';
  const r = await attempt(async () => {
    saved = await call('save_notice', { p_club: club.id, p_notice: id, d: pick(fd, ['kind', 'title', 'body', 'about_person']) });
    if (!id && fd.get('push') === 'on') note = await push('notice', saved).catch((e) => (e as Error).message);
    revalidatePath('/', 'layout');
  });
  if (r?.ok && !id) redirect(`/news/${saved}${note ? '?note=' + encodeURIComponent(note) : ''}`);
  return r;
}
export async function removeNotice(_: Result, fd: FormData): Promise<Result> {
  const { club } = await adminClub();
  const r = await attempt(async () => { await call('remove_notice', { p_club: club.id, p_notice: s(fd, 'id') }); revalidatePath('/', 'layout'); });
  if (r?.ok) redirect('/news');
  return r;
}
export async function savePush(x: { endpoint: string; key: string; auth: string }): Promise<Result> {
  return attempt(async () => { await call('save_push', { p_endpoint: x.endpoint, p_key: x.key, p_auth: x.auth }); return '이 휴대폰으로 알림을 보내 드립니다.'; });
}
export async function removePush(endpoint: string): Promise<Result> {
  return attempt(async () => { await call('remove_push', { p_endpoint: endpoint }); return '알림을 껐습니다.'; });
}

// 회비 --------------------------------------------------------------------
const num = (v: string) => (/^\d+$/.test(v.replace(/[,\s원]/g, '')) ? Number(v.replace(/[,\s원]/g, '')) : null);
export async function addDues(_: Result, fd: FormData): Promise<Result> {
  const { club } = await duesClub();
  return attempt(async () => {
    const r = await call<{ added: number; skipped: number }>('add_dues', { p_club: club.id, p_term: s(fd, 'term'), p_title: s(fd, 'title'), p_amount: num(s(fd, 'amount')), p_due: s(fd, 'due_on') || null, p_persons: fd.getAll('person_id').map(String) });
    revalidatePath('/', 'layout');
    return `${r.added}명에게 청구했습니다.${r.skipped ? ` ${r.skipped}명은 이미 같은 회비가 있어 뺐습니다.` : ''}`;
  });
}
export async function duesAction(_: Result, fd: FormData): Promise<Result> {
  await duesClub();
  return attempt(async () => {
    const id = s(fd, 'id');
    let m = '저장했습니다.';
    switch (s(fd, 'do')) {
      case 'pay': await call('add_payment', { p_charge: id, p_amount: num(s(fd, 'amount')), p_paid_on: s(fd, 'paid_on') || null, p_memo: s(fd, 'memo') }); break;
      case 'full': m = `${await call('pay_in_full', { p_charges: fd.getAll('charge').map(String), p_paid_on: s(fd, 'paid_on') || null })}명을 완납으로 적었습니다.`; break;
      case 'unpay': await call('remove_payment', { p_payment: id }); m = '지웠습니다.'; break;
      case 'remove': await call('remove_charge', { p_charge: id }); m = '지웠습니다.'; break;
      default: throw new AppError('알 수 없는 요청입니다.');
    }
    revalidatePath('/', 'layout');
    return m;
  });
}

// 회기 교체 -----------------------------------------------------------------
export async function termAction(_: Result, fd: FormData): Promise<Result> {
  const { club } = await adminClub();
  return attempt(async () => {
    let m = '저장했습니다.';
    switch (s(fd, 'do')) {
      case 'start': await call('start_next_term', { p_club: club.id }); m = '다음 회기를 준비합니다.'; break;
      case 'copy': m = `${await call('copy_officers', { p_club: club.id })}명을 가져왔습니다.`; break;
      case 'info': await call('save_club_term', { p_club: club.id, p_term: s(fd, 'term'), p_ordinal: num(s(fd, 'ordinal')), p_slogan: s(fd, 'slogan') }); break;
      case 'hand': await call('hand_over', { p_club: club.id, p_president: s(fd, 'president') || null, p_secretary: s(fd, 'secretary') || null, p_treasurer: s(fd, 'treasurer') || null }); m = '권한을 넘겼습니다.'; break;
      default: throw new AppError('알 수 없는 요청입니다.');
    }
    revalidatePath('/', 'layout');
    return m;
  });
}
