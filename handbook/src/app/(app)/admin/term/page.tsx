import Link from 'next/link';
import { adminClub, call } from '@/lib/supabase';
import { Form } from '@/components/client';
import { Back } from '@/components/ui';
import { termAction } from '@/app/actions';
import { ROLES } from '@/lib/text';
type H = { role: keyof typeof ROLES; title: string; officer: { person_id: string; name: string; joined: boolean } | null; holders: { person_id: string; name: string }[] };
export default async function Term() {
  const { club, president } = await adminClub(), [terms, hs, roster] = await Promise.all([call<any[]>('club_terms_list', { p_club: club.id }), call<H[]>('handover_status', { p_club: club.id }), call<any[]>('admin_roster', { p_club: club.id })]);
  const now = terms.find((t) => t.is_current), nxt = terms.find((t) => t.is_next), org = nxt ? await call<any[]>('club_org', { p_club: club.id, p_term: nxt.term_id }) : [];
  const Do = ({ act, label, ask, children }: { act: string; label: string; ask?: string; children?: React.ReactNode }) => <Form action={termAction} submit={label} className="line full" confirm={ask}><input type="hidden" name="do" value={act} />{children}</Form>;
  const Name = ({ t }: { t: any }) => <Do act="info" label="저장하기"><input type="hidden" name="term" value={t.term_id} /><label>몇 대<input name="ordinal" inputMode="numeric" defaultValue={t.ordinal ?? ''} placeholder="숫자만" /></label><label>회장 지침이나 구호<input name="slogan" defaultValue={t.slogan ?? ''} maxLength={200} /></label></Do>;
  const off = hs.filter((h) => h.officer && !(h.holders.length === 1 && h.holders[0].person_id === h.officer.person_id)), joined = roster.filter((p) => p.account);
  return <><Back href="/admin">관리자 메뉴</Back><h1>회기 교체</h1><p className="sub">7월 1일이 되면 임원 명단은 저절로 바뀌고 지난 명단은 그대로 남습니다. 앱 관리 권한은 저절로 바뀌지 않으니 3번에서 넘겨 주세요.</p>
    <section className="card"><h2>지금 회기 {now.label}</h2><details><summary>대수와 지침 고치기</summary><Name t={now} /></details></section>
    <section className="card"><h2>1. 다음 회기 준비</h2>{!nxt ? <><p>다음 회기 임원을 미리 넣어 둘 수 있습니다. 준비하는 동안에는 회장과 총무만 봅니다.</p><Do act="start" label="다음 회기 준비 시작" /></> : <><p><b>{nxt.label} 회기</b>{nxt.ordinal && `, 제${nxt.ordinal}대`}</p><Name key={nxt.term_id} t={nxt} /></>}</section>
    {nxt && <section className="card"><h2>2. 새 임원 넣기</h2><p>{org.length ? `지금까지 ${org.length}명을 넣었습니다.` : '아직 넣은 임원이 없습니다.'}</p>
      {org.length === 0 && <><Do act="copy" label="지금 임원 가져오기" /><p className="sub">지금 회장은 직전회장으로, 이사와 감사와 위원회는 그대로 가져옵니다. 나머지 집행부는 새로 넣어 주세요.</p></>}
      <Link className="btn line full" href={`/admin/officers?term=${nxt.term_id}`}>새 임원 넣고 빼기</Link></section>}
    <section className="card"><h2>3. 앱 관리 권한 넘기기</h2>{off.length > 0 && <p className="msg err">지금 회기 임원과 앱 권한을 가진 사람이 다릅니다.</p>}
      <ul className="list">{hs.map((h) => <li key={h.role}><span><b>{h.title}</b><span className="sub" style={{ display: 'block' }}>지금 임원: {h.officer ? h.officer.name + (h.officer.joined ? '' : ' (아직 가입 전)') : '없음'}</span><span className="sub" style={{ display: 'block' }}>앱 권한: {h.holders.map((x) => x.name).join(', ') || '없음'}</span></span></li>)}</ul>
      {president ? <Form key={JSON.stringify(hs)} action={termAction} submit="권한 넘기기" confirm="고른 분들에게 권한을 넘길까요? 이전 분들의 같은 권한은 바로 사라집니다."><input type="hidden" name="do" value="hand" />
        {hs.map((h) => <label key={h.role}>{h.title} 권한<select name={h.role} required={h.role !== 'treasurer'} defaultValue={(h.officer?.joined && h.officer.person_id) || h.holders[0]?.person_id || ''}><option value="">{h.role === 'treasurer' ? '그대로 두기' : '회원 고르기'}</option>{joined.map((p) => <option key={p.person_id} value={p.person_id}>{p.name}</option>)}</select></label>)}
        <p className="sub">앱에 가입한 회원만 고를 수 있습니다. 회장 권한을 넘기면 나는 더 이상 권한을 바꿀 수 없습니다.</p></Form> : <p className="sub">권한은 회장이 넘깁니다.</p>}</section></>;
}
