import Link from 'next/link';
import { call, db, myClub } from '@/lib/supabase';
import { Info } from '@/components/ui';
import { fmtDate } from '@/lib/text';
export default async function Club() {
  const { club, admin } = await myClub(), i = await call('club_info', { p_club: club.id });
  const docs = (await (await db()).from('club_documents').select('id,category,title').eq('club_id', club.id).order('sort').order('title')).data ?? [];
  return <>
    <h1>클럽 자료</h1>
    <section className="card"><h2>{club.name}</h2><Info rows={[['회원', `${i.members}명`], ['클럽 번호', i.club_no], ['창립일', fmtDate(i.founded_on)], ['모임', i.meeting_note], ['사무국', i.office_address],
      ['전화', i.office_phone && <a href={`tel:${i.office_phone.replace(/[^\d+]/g, '')}`}>{i.office_phone}</a>], ['팩스', i.office_fax], ['이메일', i.office_email], ['회비 계좌', i.dues_account]]} />
      {admin && <Link className="btn line full" href="/admin/club">클럽 정보 고치기</Link>}</section>
    {[...new Set(docs.map((d) => d.category))].map((c) => <section className="card" key={c}><h2>{c}</h2><ul className="list">{docs.filter((d) => d.category === c).map((d) => <li key={d.id}><Link className="who" href={`/club/${d.id}`}>{d.title}</Link></li>)}</ul></section>)}
    {docs.length === 0 && <p className="sub">윤리강령, 헌장, 연혁 같은 글이 여기에 들어갑니다.</p>}
  </>;
}
