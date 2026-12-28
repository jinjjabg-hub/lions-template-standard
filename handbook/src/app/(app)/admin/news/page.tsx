import { adminClub, call, db } from '@/lib/supabase';
import { Form } from '@/components/client';
import { Back } from '@/components/ui';
import { saveNotice } from '@/app/actions';
import { KINDS } from '@/lib/text';
export default async function Write({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { club } = await adminClub(), { id } = await searchParams, people = await call<any[]>('admin_roster', { p_club: club.id });
  const n = id ? (await (await db()).from('notices').select('*').eq('id', id).eq('club_id', club.id).maybeSingle()).data : null;
  return <><Back href={n ? `/news/${n.id}` : '/news'}>{n ? '소식 보기' : '소식'}</Back><h1>{n ? '소식 고치기' : '소식 쓰기'}</h1><section className="card"><Form action={saveNotice} submit={n ? '저장하기' : '올리기'}>{n && <input type="hidden" name="id" value={n.id} />}
    <label>종류<select name="kind" defaultValue={n?.kind ?? 'notice'}>{Object.entries(KINDS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
    <label>제목<input name="title" defaultValue={n?.title} maxLength={100} required /></label>
    <label>내용<textarea name="body" defaultValue={n?.body ?? ''} maxLength={5000} placeholder="경조사라면 날짜, 장소를 적어 주세요" /></label>
    <label>관련 회원 (고르면 소식에서 바로 전화할 수 있습니다)<select name="about_person" defaultValue={n?.about_person ?? ''}><option value="">없음</option>{people.map((p) => <option key={p.person_id} value={p.person_id}>{p.name}</option>)}</select></label>
    {!n && <label className="check"><input type="checkbox" name="push" defaultChecked /><span>올리면서 회원에게 앱 알림 보내기 (휴대폰 잠금 화면에 제목이 보입니다)</span></label>}</Form></section></>;
}
