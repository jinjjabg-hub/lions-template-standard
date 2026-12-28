import Link from 'next/link';
import { fmtWhen } from '@/lib/text';
export type Ev = { id: string; title: string; starts_at: string; place: string | null; answer_until: string | null; canceled: boolean; answer: string | null; attended: boolean | null; counts: Record<'yes' | 'no' | 'none' | 'attended', number> };
export const Nums = ({ c }: { c: Ev['counts'] }) => <div className="nums"><div><b>{c.yes}</b>참석</div><div><b>{c.no}</b>불참</div><div><b>{c.none}</b>답변 없음</div></div>;
export const EventRow = ({ e, past }: { e: Ev; past?: boolean }) => <li><Link className="who" href={`/events/${e.id}`}><span><b className={e.canceled ? 'off' : ''}>{e.title}</b> {e.canceled ? <span className="tag">취소됨</span> : past ? e.attended && <span className="tag">출석함</span> : e.answer ? <span className="tag y">{e.answer === 'yes' ? '참석' : '불참'}</span> : <span className="tag">답변 전</span>}
  <span className="sub">{fmtWhen(e.starts_at)}</span>{e.place && <span className="sub">{e.place}</span>}{past && !e.canceled && e.counts.attended > 0 && <span className="sub">{e.counts.attended}명 출석</span>}</span></Link></li>;
