import Link from 'next/link';
import { call, db, whoami } from '@/lib/supabase';
import { Answer, Logout } from '@/components/ops';
import type { Ev } from '@/components/event';
import { KINDS, fmtDate, fmtWhen, today } from '@/lib/text';
export default async function Home() {
  const me = await whoami(), club = me.clubs[0];
  if (!club) return <div className="card"><h1>{me.pending ? '총무의 승인을 기다리고 있습니다' : '아직 들어간 클럽이 없습니다'}</h1>
    <p>{me.pending ? `${me.pending} 총무가 확인하면 바로 쓸 수 있습니다. 명단에 적힌 번호나 이름과 달라서 한 번 더 확인합니다.` : '총무가 보낸 초대 링크를 눌러 주세요.'}</p>
    <Link className="btn full" href="/">다시 확인하기</Link><Logout /></div>;
  const admin = club.roles.some((r) => r !== 'treasurer'), wait = admin ? (await call<unknown[]>('list_signups', { p_club: club.id })).length : 0;
  const [events, news] = await Promise.all([call<Ev[]>('list_events', { p_club: club.id, p_limit: 10 }), (await db()).from('notices').select('id,kind,title,created_at').eq('club_id', club.id).order('created_at', { ascending: false }).limit(3)]);
  const next = events.find((e) => !e.canceled), closed = next && (new Date(next.starts_at) <= new Date() || (next.answer_until && next.answer_until < today()));
  return <>
    <div className="card"><h1>누구를 찾으세요?</h1>
      <form className="search" action="/members"><input type="search" name="q" aria-label="회원 찾기" placeholder="이름, ㄱㅁㅅ, 끝 4자리" enterKeyHint="search" /><button className="main">찾기</button></form></div>
    <nav className="quick" aria-label="바로가기"><Link href="/members">우리 클럽</Link><Link href="/org">임원</Link><Link href="/members?by=industry">업종 찾기</Link><Link href="/club">클럽 자료</Link></nav>
    {next && <section className="card"><h2>다음 행사</h2><Link className="who" href={`/events/${next.id}`}><span><b>{next.title}</b><span>{fmtWhen(next.starts_at)}</span>{next.place && <span className="sub">{next.place}</span>}</span></Link>
      {closed ? next.answer && <p>{next.answer === 'yes' ? '참석' : '불참'}으로 알리셨습니다.</p> : <><p><b>참석 여부 알리기</b></p><Answer id={next.id} answer={next.answer} /></>}</section>}
    {!!news.data?.length && <section className="card"><h2>최근 소식</h2><ul className="list">{news.data.map((n) => <li key={n.id}><Link className="who" href={`/news/${n.id}`}><span><b>{n.title}</b><span className="sub">{KINDS[n.kind as keyof typeof KINDS]} · {fmtDate(n.created_at)}</span></span></Link></li>)}</ul><Link className="btn line full" href="/news">소식 모두 보기</Link></section>}
    {!admin && club.roles.length > 0 && <Link className="btn line full" href="/admin/dues">회비 관리</Link>}
    {admin && <Link className="btn line full" href="/admin">관리자 메뉴{wait > 0 && <span className="tag y" style={{ marginLeft: 10 }}>가입 신청 {wait}건</span>}</Link>}
  </>;
}
