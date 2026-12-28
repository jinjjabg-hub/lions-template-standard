import Link from 'next/link';
import { call, myClub } from '@/lib/supabase';
import { EventRow, type Ev } from '@/components/event';
export default async function Events() {
  const { club, admin } = await myClub(), [next, past] = await Promise.all([call<Ev[]>('list_events', { p_club: club.id }), call<Ev[]>('list_events', { p_club: club.id, p_past: true })]);
  return <><h1>행사</h1>
    {admin && <Link className="btn main full" href="/admin/events">행사 만들기</Link>}
    <section className="card"><h2>다가오는 행사</h2>{next.length ? <ul className="list">{next.map((e) => <EventRow key={e.id} e={e} />)}</ul> : <p className="sub">잡힌 행사가 없습니다.</p>}</section>
    {past.length > 0 && <section className="card"><h2>지난 행사</h2><ul className="list">{past.map((e) => <EventRow key={e.id} e={e} past />)}</ul></section>}</>;
}
