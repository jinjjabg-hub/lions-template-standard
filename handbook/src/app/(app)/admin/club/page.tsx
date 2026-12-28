import { adminClub, call } from '@/lib/supabase';
import { Form } from '@/components/client';
import { Fields } from '@/components/fields';
import { Back } from '@/components/ui';
import { saveClub } from '@/app/actions';
export default async function Page() {
  const { club } = await adminClub(), v = await call('club_info', { p_club: club.id });
  return <><Back href="/admin">관리자 메뉴</Back><h1>클럽 정보</h1><section className="card"><Form action={saveClub}><Fields v={v} list={[['club_no', '클럽 번호'], ['founded_on', '창립일', 'date'], ['meeting_note', '모임 (예: 월례회 매월 18일)'], ['office_address', '사무국 주소'], ['office_phone', '전화', 'tel'], ['office_fax', '팩스', 'tel'], ['office_email', '이메일', 'email'], ['dues_account', '회비 계좌']]} /></Form></section></>;
}
