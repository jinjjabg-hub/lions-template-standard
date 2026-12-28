import { adminClub, call } from '@/lib/supabase';
import { Form } from '@/components/client';
import { Back } from '@/components/ui';
import { decide } from '@/app/actions';
import { fmtPhone, fmtTime } from '@/lib/text';
import { Invite } from './form';
export default async function Signup() {
  const { club } = await adminClub();
  const [wait, roster, until] = await Promise.all([call<any[]>('list_signups', { p_club: club.id }), call<any[]>('admin_roster', { p_club: club.id }), call<string | null>('invite_status', { p_club: club.id })]);
  const free = roster.filter((p) => !p.account);
  return <><Back href="/admin">관리자 메뉴</Back><h1>초대와 가입 승인</h1>
    <section className="card"><h2>초대 링크</h2><p className="sub">명단의 이름, 번호와 맞으면 바로 가입됩니다. 다르면 아래에서 승인합니다.</p><Invite club={club.name} until={until && fmtTime(until)} /></section>
    <h2>기다리는 신청 {wait.length}건</h2>{wait.length === 0 && <p className="card">기다리는 신청이 없습니다.</p>}
    {wait.map((w) => <section className="card" key={w.id}><h2>{w.name}</h2><p>{fmtPhone(w.phone)} <span className="sub">{fmtTime(w.at)}</span></p><p className="sub">아는 분인지 전화로 확인한 뒤 승인해 주세요.</p>
      <Form action={decide} submit="승인하기"><input type="hidden" name="id" value={w.id} /><input type="hidden" name="do" value="yes" />
        <label>명단에서 누구인가요<select name="person_id" defaultValue={free.find((p) => p.name.replace(/\s/g, '') === w.name.replace(/\s/g, ''))?.person_id ?? ''}><option value="">명단에 없음 (새 회원으로 더하기)</option>{free.map((p) => <option key={p.person_id} value={p.person_id}>{p.name} {fmtPhone(p.phone)}</option>)}</select></label></Form>
      <Form action={decide} submit="거절하기" className="red full" confirm={`${w.name}님의 신청을 거절할까요?`}><input type="hidden" name="id" value={w.id} /><input type="hidden" name="do" value="no" /></Form></section>)}
  </>;
}
