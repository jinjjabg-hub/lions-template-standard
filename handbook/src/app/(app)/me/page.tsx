import { SpousePhotoForm, PhotoForm } from '@/components/photo';
import Link from 'next/link';
import { call, db, whoami } from '@/lib/supabase';
import { redirect } from 'next/navigation';
import { AutoSelect, Form } from '@/components/client';
import { Basic, HomeF, Work } from '@/components/fields';
import { Face } from '@/components/ui';
import { Logout, PushSwitch } from '@/components/ops';
import { pushKey } from '@/lib/push';
import { savePhoto, savePrivacy, saveSpousePhoto, saveProfile, saveSpouse } from '@/app/actions';
import { ACTIONS, ITEMS, SCOPES, fmtDate, fmtPhone, fmtTime, today, won, type Scope } from '@/lib/text';
export default async function Me({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const club = (await whoami()).clubs[0];
  if (!club) redirect('/');
  const v = await call('my_profile'), hi = (await searchParams).welcome;
  // 연결 클럽 화면이 생기기 전까지는 두 범위만 고르게 한다
  const scopes = (item: string): [string, string][] => (['private', 'club'] as Scope[]).filter((s) => !(item === 'name' && s === 'private')).concat(['private', 'club'].includes(v.privacy[item]) ? [] : [v.privacy[item]]).map((s) => [s, SCOPES[s]]);
  const [{ data }, att, info] = await Promise.all([(await db()).from('dues_charges').select('id,title,amount,due_on,dues_payments(amount,paid_on)').eq('club_id', club.id).eq('person_id', v.id).order('due_on', { ascending: false }).limit(50), call('my_attendance', { p_club: club.id }), call('club_info', { p_club: club.id })]);
  const dues = (data ?? []).map((c) => ({ ...c, left: c.amount - c.dues_payments.reduce((n, p) => n + p.amount, 0) })), owe = dues.filter((c) => c.left > 0);
  return <>
    <h1>내 정보</h1>
    {hi && <p className="msg ok">가입했습니다. 내 정보가 맞는지, 누구에게 보일지 한 번 봐 주세요.</p>}
    <section className="card"><div className="row" style={{ gap: 18 }}><Face id={v.id} name={v.name} has={v.has_photo} big /><div className="grow"><h2>{v.name}</h2><p>{fmtPhone(v.phone)}</p><p className="sub">이름과 번호는 총무가 고칩니다.</p></div></div>
      <details><summary>사진 바꾸기</summary><PhotoForm />
        {v.has_photo && <div style={{ marginTop: 12 }}><Form action={savePhoto} submit="사진 지우기" className="red full" confirm="사진을 지울까요?"><input type="hidden" name="remove" value="1" /></Form></div>}</details></section>
    <section className="card"><h2>내 회비</h2>{owe.length ? <><p>낼 돈 <b>{won(owe.reduce((n, c) => n + c.left, 0))}</b></p><ul className="list">{owe.map((c) => <li key={c.id}><span className="grow"><b>{c.title}</b>{c.due_on && <span className="sub" style={{ display: 'block' }}>{fmtDate(c.due_on)}까지{c.due_on < today() && ' (지남)'}</span>}</span><b>{won(c.left)}</b></li>)}</ul>{info.dues_account && <p className="sub">계좌: {info.dues_account}</p>}</> : <p>{dues.length ? '낼 회비가 없습니다.' : '아직 청구된 회비가 없습니다.'}</p>}
      {dues.some((c) => c.dues_payments.length) && <details><summary>낸 기록 보기</summary><ul className="list">{dues.flatMap((c) => c.dues_payments.map((p, i) => <li key={c.id + i}><span className="grow">{c.title}<span className="sub" style={{ display: 'block' }}>{fmtDate(p.paid_on)}</span></span><span>{won(p.amount)}</span></li>))}</ul></details>}
      <p className="sub">나와 회장, 총무, 재무만 봅니다.</p></section>
    {att?.total > 0 && <section className="card"><h2>내 출석</h2><p>이번 회기 행사 {att.total}번 중 <b>{att.attended}번</b> 출석했습니다.</p></section>}
    <PushSwitch vapid={pushKey()} />
    <section className="card"><h2>누구에게 보여줄까요</h2><p className="sub">고르면 바로 저장됩니다. 비공개로 하면 다른 회원 화면에서 그 줄이 통째로 사라집니다.</p>
      {Object.entries(ITEMS).map(([k, l]) => k === 'name' ? <p key={k}><b>{l}</b><br /><span className="sub">우리 클럽 회원에게는 늘 보입니다.</span></p>
        : <AutoSelect key={k} name="scope" label={l} value={v.privacy[k]} options={scopes(k)} action={savePrivacy} hidden={{ item: k }} />)}
      <p className="sub">휴대폰 번호는 비공개로 해도 회장과 총무는 볼 수 있습니다.</p></section>
    <section className="card"><h2>내 정보 고치기</h2>
      <details><summary>이름 표기, 생일, 이메일</summary><Form action={saveProfile}><Basic v={v} /></Form></details>
      <details><summary>사업장</summary><Form action={saveProfile}><Work v={v} /></Form></details>
      <details><summary>집</summary><Form action={saveProfile}><HomeF v={v} /></Form></details>
      <details><summary>배우자</summary><Form action={saveSpouse}><p className="sub">배우자 본인의 동의를 받은 때만 적어 주세요. 위에서 비공개로 하지 않으면 우리 클럽 회원에게 보입니다. 이름을 비우고 저장하면 사진까지 지워집니다.</p>
        <label>배우자 이름<input name="spouse_name" defaultValue={v.spouse?.name ?? ''} /></label><label>배우자 휴대폰<input name="spouse_phone" type="tel" defaultValue={fmtPhone(v.spouse?.phone)} /></label>
        <label className="check"><input type="checkbox" name="consented" /><span>배우자에게 동의를 받았습니다</span></label></Form>
        {v.spouse && <div style={{ display: 'grid', gap: 12, marginTop: 20 }}>{v.spouse.has_photo && <><img className="face big" src={`/api/photo/${v.id}?spouse`} alt="배우자 사진" loading="lazy" /><Form action={saveSpousePhoto} submit="배우자 사진 지우기" className="red full" confirm="배우자 사진을 지울까요?"><input type="hidden" name="remove" value="1" /></Form></>}<SpousePhotoForm /></div>}</details></section>
    <section className="card"><h2>내 정보를 열어 본 관리자</h2>{v.viewed.length ? <ul className="list">{v.viewed.map((x: any, i: number) => <li key={i}><span className="grow"><b>{x.who}</b><span className="sub" style={{ display: 'block' }}>{ACTIONS[x.action]}</span></span><span className="sub">{fmtTime(x.at)}</span></li>)}</ul> : <p className="sub">아직 없습니다.</p>}</section>
    <div className="row"><Link className="btn line grow" href="/privacy">개인정보처리방침</Link><Logout /></div>
  </>;
}
