import { adminClub, call } from '@/lib/supabase';
import { Back } from '@/components/ui';
export default async function Attendance({ searchParams }: { searchParams: Promise<{ term?: string }> }) {
  const { club } = await adminClub(), want = (await searchParams).term, terms = (await call<any[]>('club_terms_list', { p_club: club.id })).filter((t) => !t.is_next), t = terms.find((x) => x.term_id === want) ?? terms.find((x) => x.is_current);
  const list = await call<{ person_id: string; name: string; total: number; attended: number }[]>('attendance_list', { p_club: club.id, p_term: t.term_id });
  return <><Back href="/admin">관리자 메뉴</Back><h1>회원별 출석</h1><p className="sub">{t.label} 회기에 출석을 적은 행사만 셉니다. 입회 전 행사는 뺍니다. 회장과 총무만 봅니다.</p>
    {terms.length > 1 && <form className="search"><label>회기<select name="term" defaultValue={t.term_id} key={t.term_id}>{terms.map((x) => <option key={x.term_id} value={x.term_id}>{x.label}</option>)}</select></label><button className="line" style={{ alignSelf: 'end' }}>보기</button></form>}
    <ul className="card list">{[...list].sort((a, b) => (b.total ? b.attended / b.total : -1) - (a.total ? a.attended / a.total : -1)).map((p) => <li key={p.person_id}><b className="grow">{p.name}</b><span>{p.total ? `${p.total}번 중 ${p.attended}번` : '기록 없음'}</span></li>)}</ul></>;
}
