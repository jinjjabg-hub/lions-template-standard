import Link from 'next/link';
import { call, myClub } from '@/lib/supabase';
import { Call, Face } from '@/components/ui';
type P = { id: string; grp: string; title: string; committee: string | null; name: string; person_id: string | null; has_photo: boolean; phone: string | null };
const Row = ({ p, label }: { p: P; label?: string }) => {
  const inner = <><Face id={p.person_id} name={p.name} has={p.has_photo} /><span>{label !== '' && <span className="sub">{label ?? p.title}</span>}<b>{p.name}</b></span></>;
  return <li>{p.person_id ? <Link className="who" href={`/members/${p.person_id}`} prefetch={false}>{inner}</Link> : <span className="who">{inner}</span>}{p.phone && <Call phone={p.phone} name={p.name} />}</li>;
};
export default async function Org({ searchParams }: { searchParams: Promise<{ term?: string }> }) {
  const { club } = await myClub(), terms = await call<any[]>('club_terms_list', { p_club: club.id });
  const want = (await searchParams).term, t = terms.find((x) => x.term_id === want) ?? terms.find((x) => x.is_current) ?? terms[0];
  const all: P[] = t ? await call('club_org', { p_club: club.id, p_term: t.term_id }) : [];
  const g = (k: string) => all.filter((p) => p.grp === k), coms = [...new Set(g('committee').map((p) => p.committee ?? '위원회'))];
  const Sec = ({ title, list, open, same }: { title: string; list: P[]; open?: boolean; same?: boolean }) => list.length ? <details className="card" open={open}><summary>{title} {list.length}명</summary><ul className="list">{list.map((p) => <Row key={p.id} p={p} label={same ? '' : undefined} />)}</ul></details> : null;
  return <>
    <h1>{club.name} 임원</h1>
    {terms.length > 1 && <form className="search"><label>회기<select name="term" defaultValue={t.term_id} key={t.term_id}>{terms.map((x) => <option key={x.term_id} value={x.term_id}>{x.label}{x.ordinal ? ` (제${x.ordinal}대)` : ''}{x.is_current ? ' 지금' : ''}</option>)}</select></label><button className="line" style={{ alignSelf: 'end' }}>보기</button></form>}
    {t && <p className="sub">{t.label} 회기{t.ordinal ? `, 제${t.ordinal}대` : ''}</p>}
    {t?.slogan && <p className="card"><b>{t.slogan}</b></p>}
    {all.length === 0 && <p className="card">이 회기의 임원이 아직 없습니다.</p>}
    <Sec title="집행부" list={g('exec')} open /><Sec title="이사와 고문" list={g('board')} same={g('board').every((p) => p.title === '이사')} /><Sec title="감사" list={g('audit')} same />
    {coms.map((c) => <Sec key={c} title={`${c} 위원회`} list={g('committee').filter((p) => (p.committee ?? '위원회') === c)} />)}<Sec title="그 밖의 직책" list={g('other')} />
  </>;
}
