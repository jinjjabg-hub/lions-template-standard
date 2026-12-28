import { notFound } from 'next/navigation';
import { adminClub, call } from '@/lib/supabase';
import { Form } from '@/components/client';
import { Basic, HomeF, Work } from '@/components/fields';
import { Back } from '@/components/ui';
import { memberAction, saveMember } from '@/app/actions';
import { MEMBER_TYPES, fmtPhone } from '@/lib/text';
import { Open } from './open';
export default async function Edit({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, { club, me } = await adminClub(), p = (await call<any[]>('admin_roster', { p_club: club.id })).find((x) => x.person_id === id);
  if (!p) notFound();
  async function load() {
    'use server';
    const { club } = await adminClub(), v = await call('admin_open_member', { p_club: club.id, p_person: id });
    return <Form action={saveMember}><input type="hidden" name="person_id" value={id} />
      <label>이름<input name="name" defaultValue={v.name} required /></label><label>휴대폰<input name="phone" type="tel" defaultValue={fmtPhone(v.phone)} /></label>
      {v.account && <p className="sub">번호가 바뀐 회원은 여기서 번호를 고친 뒤 아래 "로그인 끊기"를 하고, 새 번호로 초대 링크를 열게 해 주세요.</p>}
      <label>상태<select name="status" defaultValue={v.status}><option value="active">활동</option><option value="leave">휴회</option></select></label>
      <label>회원 구분<select name="member_type" defaultValue={v.member_type}>{MEMBER_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
      <label>입회일<input name="joined_on" type="date" defaultValue={v.joined_on ?? ''} /></label><label>스폰서<input name="sponsor_name" defaultValue={v.sponsor_name ?? ''} /></label>
      {!v.account && <label>종이 동의서 받은 날<input name="paper_consent_on" type="date" defaultValue={v.paper_consent_on ?? ''} /><span className="sub">날짜를 적으면 가입 전에도 우리 클럽 회원에게 번호가 보입니다.</span></label>}
      <details><summary>이름 표기, 생일, 이메일</summary><div className="card" style={{ padding: '8px 0' }}><Basic v={v} /></div></details><details><summary>사업장</summary><div className="card" style={{ padding: '8px 0' }}><Work v={v} /></div></details><details><summary>집</summary><div className="card" style={{ padding: '8px 0' }}><HomeF v={v} /></div></details></Form>;
  }
  const Act = ({ fn, label, ask }: { fn: string; label: string; ask: string }) => <Form action={memberAction} submit={label} className="red full" confirm={ask}><input type="hidden" name="fn" value={fn} /><input type="hidden" name="person_id" value={id} /></Form>;
  return <><Back href="/admin/members">회원 명단</Back><h1>{p.name}</h1><p className="sub">{fmtPhone(p.phone) || '번호 없음'} · {p.account ? '앱에 가입함' : '가입 전'}{p.title && ` · ${p.title}`}</p>
    <section className="card"><h2>정보 고치기</h2><Open load={load} /></section>
    <section className="card"><h2>그 밖의 일</h2>{p.account && id !== me.person_id && <Act fn="unlink_account" label="로그인 끊기" ask={`${p.name}님의 로그인을 끊을까요? 그분이 쓴 나만 보는 메모도 지워집니다.`} />}
      <Act fn="withdraw_member" label="퇴회 처리하기" ask={`${p.name}님을 퇴회 처리할까요? 바로 명단에서 빠지고, 30일 안에는 되돌릴 수 있습니다.`} /></section></>;
}
