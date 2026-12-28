import Link from 'next/link';
import { notFound } from 'next/navigation';
import { call, myClub } from '@/lib/supabase';
import { Nums } from '@/components/event';
import { Answer } from '@/components/ops';
import { Back, Info, PersonRow } from '@/components/ui';
import { fmtDate, fmtWhen } from '@/lib/text';
export default async function Event({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; await myClub();
  const e = /^[0-9a-f-]{36}$/.test(id) ? await call('event_detail', { p_event: id }) : null;
  if (!e) notFound();
  return <><Back href="/events">행사</Back>
    <section className="card"><h1 className={e.canceled ? 'off' : ''}>{e.title}</h1>{e.canceled && <p className="msg err">취소된 행사입니다.</p>}
      <Info rows={[['언제', fmtWhen(e.starts_at)], ['어디서', e.place], ['답변 마감', !e.closed && e.answer_until && `${fmtDate(e.answer_until)}까지`]]} />{e.body && <p className="body">{e.body}</p>}</section>
    {!e.canceled && !e.started && <section className="card"><h2>참석 여부 알리기</h2>{e.closed ? <p>답변 마감이 지났습니다. {e.answer ? `${e.answer === 'yes' ? '참석' : '불참'}으로 알리셨습니다. ` : ''}바꾸려면 총무에게 직접 알려 주세요.</p>
      : <><Answer id={id} answer={e.answer} /><p className="sub">참석을 누르면 우리 클럽 회원에게 이름이 보입니다. 마감 전에는 바꿀 수 있습니다.</p></>}</section>}
    {e.started && e.attended && <p className="msg ok">출석한 행사입니다.</p>}
    {!e.canceled && <section className="card"><h2>{e.started ? '참석 답변' : '지금까지 답변'}</h2><Nums c={e.counts} />{e.started && e.counts.attended > 0 && <p>실제 출석 <b>{e.counts.attended}명</b></p>}</section>}
    {!e.canceled && e.going.length > 0 && <section className="card"><h2>{e.started ? '참석이라고 답한 회원' : '만날 회원'}</h2><ul className="list">{e.going.map((p: any) => <PersonRow key={p.person_id} p={p} />)}</ul></section>}
    {e.manage && <Link className="btn line full" href={`/admin/events/${id}`}>행사 관리 (답변, 출석, 고치기)</Link>}</>;
}
