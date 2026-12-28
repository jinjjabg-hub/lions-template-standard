import Link from 'next/link';
import { notFound } from 'next/navigation';
import { adminClub, call } from '@/lib/supabase';
import { Form } from '@/components/client';
import { Nums } from '@/components/event';
import { Attendance, SmsGroup } from '@/components/ops';
import { Back, Call } from '@/components/ui';
import { answerFor, eventAction } from '@/app/actions';
import { fmtWhen, toInput, today } from '@/lib/text';
import { EventForm } from '../form';
type P = { person_id: string; name: string; title: string | null; phone: string | null; status: string; answer: string | null; attended: boolean; push: boolean };
export default async function Manage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ note?: string }> }) {
  const { club } = await adminClub(), { id } = await params, note = (await searchParams).note?.slice(0, 200);
  const e = /^[0-9a-f-]{36}$/.test(id) ? await call('event_detail', { p_event: id }) : null;
  if (!e?.manage) notFound();
  const all = await call<P[]>('event_roster', { p_event: id }), none = all.filter((p) => !p.answer && p.status === 'active'), day = toInput(e.starts_at).slice(0, 10) <= today();
  const rank = (p: P) => (p.answer === 'yes' ? 0 : p.answer ? 2 : 1);
  const Do = ({ act, label, ask, red = true }: { act: string; label: string; ask?: string; red?: boolean }) => <Form action={eventAction} submit={label} className={(red ? 'red' : 'line') + ' full'} confirm={ask}><input type="hidden" name="id" value={id} /><input type="hidden" name="do" value={act} /></Form>;
  const Row = ({ p }: { p: P }) => <li style={{ flexWrap: 'wrap' }}><span className="grow"><b>{p.name}</b>{p.title && <span className="sub" style={{ display: 'block' }}>{p.title}</span>}</span>
    {(['yes', 'no'] as const).filter((a) => a !== p.answer).map((a) => <Form key={a} action={answerFor} submit={<span aria-label={`${p.name} ${a === 'yes' ? '참석' : '불참'}으로 적기`}>{a === 'yes' ? '참석' : '불참'}</span>} className="line small"><input type="hidden" name="id" value={id} /><input type="hidden" name="person_id" value={p.person_id} /><input type="hidden" name="answer" value={a} /></Form>)}
    {p.phone && !p.answer && <Call phone={p.phone} name={p.name} />}</li>;
  return <><Back href={`/events/${id}`}>행사 화면</Back><h1>{e.title}</h1><p className="sub">{fmtWhen(e.starts_at)}</p>
    {note && <p className="msg ok">행사를 만들었습니다. {note}</p>}{e.canceled && <p className="msg err">취소된 행사입니다.</p>}
    {!e.canceled && <>
      {day && <section className="card"><h2>출석 체크</h2><Attendance id={id} people={[...all].sort((a, b) => rank(a) - rank(b))} /></section>}
      <section className="card"><h2>답변</h2><Nums c={e.counts} />
        {!e.started && none.length > 0 && <><h2>아직 답하지 않은 회원 {none.length}명</h2><Do act="remind" label={`앱 알림 보내기 (알림 켠 회원 ${none.filter((p) => p.push).length}명)`} red={false} />
          {none.some((p) => !p.push && p.phone) && <><p>알림을 켜지 않은 회원에게는 문자를 쓰세요.</p><SmsGroup phones={none.filter((p) => !p.push && p.phone).map((p) => p.phone!)} text={`[${club.name}] ${e.title}\n${fmtWhen(e.starts_at)}${e.place ? `, ${e.place}` : ''}\n참석 여부를 알려 주세요.`} path={`/events/${id}`} /></>}</>}
        {none.length > 0 && <details><summary>미응답 회원 보기, 전화로 들은 답 적기</summary><ul className="list">{none.map((p) => <Row key={p.person_id} p={p} />)}</ul></details>}
        {(['yes', 'no'] as const).map((a) => { const l = all.filter((p) => p.answer === a); return l.length > 0 && <details key={a}><summary>{a === 'yes' ? '참석' : '불참'} {l.length}명 보기, 고치기</summary><ul className="list">{l.map((p) => <Row key={p.person_id} p={p} />)}</ul></details>; })}</section></>}
    {e.host && <section className="card"><h2>행사 고치기</h2>{!e.canceled && <details><summary>이름, 날짜, 장소, 안내 글</summary><EventForm e={e} /></details>}
      <Link className="btn line full" href={`/admin/events?copy=${id}`}>이 행사를 본떠 새로 만들기</Link>
      {e.canceled ? <Do act="reopen" label="취소 되돌리기" red={false} ask="행사를 다시 엽니다. 알림은 가지 않으니 회원에게 따로 알려 주세요." /> : !e.started && <Do act="cancel" label="행사 취소하기" ask="행사를 취소할까요? 알림을 켠 회원에게 취소 알림이 갑니다." />}
      {e.counts.yes + e.counts.no + e.counts.attended === 0 && <Do act="remove" label="행사 지우기" ask="잘못 만든 행사를 지울까요? 되돌릴 수 없습니다." />}</section>}</>;
}
