import { adminClub, call } from '@/lib/supabase';
import { Form } from '@/components/client';
import { Back } from '@/components/ui';
import { removePosition, savePosition, setRole } from '@/app/actions';
import { ROLES, TITLES } from '@/lib/text';
export default async function Officers({ searchParams }: { searchParams: Promise<{ term?: string }> }) {
  const { club, president, me } = await adminClub(), [terms, roster] = await Promise.all([call<any[]>('club_terms_list', { p_club: club.id }), call<any[]>('admin_roster', { p_club: club.id })]);
  const want = (await searchParams).term, t = terms.find((x) => x.term_id === want && x.is_next) ?? terms.find((x) => x.is_current), org = t ? await call<any[]>('club_org', { p_club: club.id, p_term: t.term_id }) : [];
  const people = <><option value="">회원 고르기</option>{roster.map((p) => <option key={p.person_id} value={p.person_id}>{p.name}</option>)}</>;
  return <><Back href={t?.is_next ? '/admin/term' : '/admin'}>{t?.is_next ? '회기 교체' : '관리자 메뉴'}</Back><h1>{t?.is_next ? '다음 회기 임원' : '임원과 관리 권한'}</h1>
    <section className="card"><h2>{t?.label} 임원 더하기</h2><Form action={savePosition} submit="임원 넣기"><input type="hidden" name="term" value={t?.term_id} /><label>회원<select name="person_id" required>{people}</select></label>
      <label>직책<select name="title" required>{TITLES.map((x) => <option key={x}>{x}</option>)}</select></label><label>분과 이름<input name="committee" placeholder="위원장과 위원일 때만. 예: 국제친선" /></label></Form></section>
    <section className="card"><h2>{t?.is_next ? '넣은' : '지금'} 임원 {org.length}명</h2><ul className="list">{org.map((o) => <li key={o.id} style={{ flexWrap: 'wrap' }}><span className="grow"><b>{o.name}</b><span className="sub" style={{ display: 'block' }}>{o.committee} {o.title}</span></span><Form action={removePosition} submit="빼기" className="red small" confirm={`${o.name}님을 ${o.title}에서 뺄까요?`}><input type="hidden" name="id" value={o.id} /></Form></li>)}</ul></section>
    {!t?.is_next && <section className="card"><h2>앱 관리 권한</h2><p className="sub">직책과 따로 줍니다. 회장 권한을 가진 사람만 바꿀 수 있고, 회장이나 총무 권한은 한 명 이상 남아야 합니다.</p>
      <ul className="list">{roster.flatMap((p) => p.roles.map((r: keyof typeof ROLES) => <li key={p.person_id + r} style={{ flexWrap: 'wrap' }}><span className="grow"><b>{p.name}</b>{p.person_id === me.person_id && ' (나)'}<span className="sub" style={{ display: 'block' }}>{ROLES[r]} 권한</span></span>
        {president && <Form action={setRole} submit="권한 빼기" className="red small" confirm={`${p.name}님의 ${ROLES[r]} 권한을 뺄까요?`}><input type="hidden" name="person_id" value={p.person_id} /><input type="hidden" name="role" value={r} /><input type="hidden" name="on" value="0" /></Form>}</li>))}</ul>
      {president && <Form action={setRole} submit="권한 주기"><input type="hidden" name="on" value="1" /><label>회원<select name="person_id" required><option value="">가입한 회원 고르기</option>{roster.filter((p) => p.account).map((p) => <option key={p.person_id} value={p.person_id}>{p.name}</option>)}</select></label>
        <label>권한<select name="role">{Object.entries(ROLES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label></Form>}</section>}</>;
}
