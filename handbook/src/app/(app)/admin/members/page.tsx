import Link from 'next/link';
import { adminClub, call } from '@/lib/supabase';
import { Form } from '@/components/client';
import { Back } from '@/components/ui';
import { memberAction, saveMember } from '@/app/actions';
import { fmtDate, fmtPhone } from '@/lib/text';
export default async function Roster() {
  const { club } = await adminClub(), [list, gone] = await Promise.all([call<any[]>('admin_roster', { p_club: club.id }), call<any[]>('list_withdrawn', { p_club: club.id })]);
  return <><Back href="/admin">관리자 메뉴</Back><h1>회원 명단</h1><p className="sub">모두 {list.length}명, 앱에 가입한 회원 {list.filter((p) => p.account).length}명</p>
    <details className="card"><summary>회원 한 명 더하기</summary><Form action={saveMember} submit="더하기"><label>이름<input name="name" required /></label><label>휴대폰<input name="phone" type="tel" placeholder="010-0000-0000" /></label></Form></details>
    <ul className="card list" style={{ gap: 0 }}>{list.map((p) => <li key={p.person_id}><Link className="who" href={`/admin/members/${p.person_id}`} prefetch={false}><span><b>{p.name}</b> {p.status === 'leave' && <span className="tag">휴회</span>} {!p.account && <span className="tag">{p.paper_consent_on ? '종이 동의' : '가입 전'}</span>}<span className="sub">{fmtPhone(p.phone) || '번호 없음'}{p.title && ` · ${p.title}`}</span></span></Link></li>)}</ul>
    <form action="/api/roster" method="post"><button className="line full">명단 내려받기 (엑셀)</button><p className="sub">내려받은 사람과 시간이 기록됩니다. 비공개 항목은 들어가지 않습니다.</p></form>
    {gone.length > 0 && <details className="card"><summary>퇴회한 회원 {gone.length}명</summary><p className="sub">퇴회한 지 30일이 지나면 저절로 지워집니다.</p>{gone.map((p) => <div key={p.person_id} className="card" style={{ padding: '12px 0' }}><p><b>{p.name}</b> <span className="sub">{fmtDate(p.withdrawn_at)} 퇴회</span></p>
      <Form action={memberAction} submit="되돌리기" className="line full"><input type="hidden" name="fn" value="restore_member" /><input type="hidden" name="person_id" value={p.person_id} /></Form>
      <Form action={memberAction} submit="지금 완전히 지우기" className="red full" confirm={`${p.name}님의 정보를 지울까요? 되돌릴 수 없습니다.`}><input type="hidden" name="fn" value="erase_now" /><input type="hidden" name="person_id" value={p.person_id} /></Form></div>)}</details>}
  </>;
}
