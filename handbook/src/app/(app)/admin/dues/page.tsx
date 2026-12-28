import Link from 'next/link';
import { call, db, duesClub } from '@/lib/supabase';
import { Form } from '@/components/client';
import { PickMembers } from '@/components/ops';
import { Back } from '@/components/ui';
import { addDues, duesAction } from '@/app/actions';
import { fmtDate, today, won } from '@/lib/text';
type C = { id: string; person_id: string | null; person_name: string; title: string; amount: number; due_on: string | null; dues_payments: { id: string; amount: number; paid_on: string; memo: string | null }[] };
const paid = (c: C) => c.dues_payments.reduce((n, p) => n + p.amount, 0), sum = (l: C[], f: (c: C) => number) => l.reduce((n, c) => n + f(c), 0);
export default async function Dues({ searchParams }: { searchParams: Promise<{ term?: string; title?: string }> }) {
  const { club, edit, admin } = await duesClub(), q = await searchParams, terms = (await call<any[]>('club_terms_list', { p_club: club.id })).filter((t) => !t.is_next);
  const t = terms.find((x) => x.term_id === q.term) ?? terms.find((x) => x.is_current), url = (title?: string) => '/admin/dues?' + new URLSearchParams({ term: t.term_id, ...(title && { title }) });
  const { data } = await (await db()).from('dues_charges').select('id,person_id,person_name,title,amount,due_on,dues_payments(id,amount,paid_on,memo)').eq('club_id', club.id).eq('term_id', t.term_id).order('person_name').limit(5000);
  const all = (data ?? []) as C[], one = q.title && all.some((c) => c.title === q.title) ? all.filter((c) => c.title === q.title) : null;
  if (one) {
    const due = one.filter((c) => paid(c) < c.amount), done = one.filter((c) => paid(c) >= c.amount);
    const Rec = ({ c }: { c: C }) => <details><summary>{c.person_name} {paid(c) >= c.amount ? '완납' : `${won(c.amount - paid(c))} 남음`}</summary>
      <p className="sub">청구 {won(c.amount)}{c.person_id && <> · <Link href={`/members/${c.person_id}`} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44 }}>회원 카드 보기</Link></>}</p>
      {c.dues_payments.length > 0 && <ul className="list">{c.dues_payments.map((p) => <li key={p.id} style={{ flexWrap: 'wrap' }}><span className="grow"><b>{won(p.amount)}</b><span className="sub" style={{ display: 'block' }}>{fmtDate(p.paid_on)}{p.memo && `, ${p.memo}`}</span></span>
        {edit && <Form action={duesAction} submit="지우기" className="red small" confirm={`${c.person_name}님이 낸 ${won(p.amount)} 기록을 지울까요?`}><input type="hidden" name="do" value="unpay" /><input type="hidden" name="id" value={p.id} /></Form>}</li>)}</ul>}
      {edit && paid(c) < c.amount && <Form action={duesAction} submit="낸 돈 적기" className="line full"><input type="hidden" name="do" value="pay" /><input type="hidden" name="id" value={c.id} />
        <label>낸 금액<input name="amount" inputMode="numeric" defaultValue={(c.amount - paid(c)).toLocaleString('ko-KR')} required /></label><label>낸 날짜<input name="paid_on" type="date" defaultValue={today()} max={today()} required /></label><label>메모<input name="memo" maxLength={200} /></label></Form>}
      {edit && c.dues_payments.length === 0 && <div style={{ marginTop: 12 }}><Form action={duesAction} submit="이 회원의 청구 지우기 (면제)" className="red full" confirm={`${c.person_name}님의 ${c.title} 청구를 지울까요?`}><input type="hidden" name="do" value="remove" /><input type="hidden" name="id" value={c.id} /></Form></div>}</details>;
    return <><Back href={url()}>회비</Back><h1>{q.title}</h1><p className="sub">{t.label} 회기{one[0].due_on && `, ${fmtDate(one[0].due_on)}까지`}</p>
      <section className="card"><p>받은 돈 <b>{won(sum(one, paid))}</b> / {won(sum(one, (c) => c.amount))}</p><p>낸 회원 <b>{done.length}명</b>, 덜 낸 회원 <b>{due.length}명</b></p></section>
      {edit && due.length > 0 && <section className="card"><h2>한꺼번에 완납 적기</h2><Form key={due.map((c) => c.id).join()} action={duesAction} submit="고른 회원 완납으로 적기"><input type="hidden" name="do" value="full" /><div className="pick">{due.map((c) => <label key={c.id} className="check"><input type="checkbox" name="charge" value={c.id} /><span>{c.person_name}</span></label>)}</div>
        <label>낸 날짜<input name="paid_on" type="date" defaultValue={today()} max={today()} required /></label></Form></section>}
      {due.length > 0 && <section className="card"><h2>덜 낸 회원</h2>{due.map((c) => <Rec key={c.id} c={c} />)}</section>}{done.length > 0 && <section className="card"><h2>다 낸 회원</h2>{done.map((c) => <Rec key={c.id} c={c} />)}</section>}</>;
  }
  const titles = [...new Set(all.map((c) => c.title))], people = edit ? await call<any[]>('dues_people', { p_club: club.id }) : [];
  return <><Back href={admin ? '/admin' : '/'}>{admin ? '관리자 메뉴' : '홈'}</Back><h1>회비</h1>
    <p className="sub">받은 돈을 적어 두는 곳입니다. 앱에서 결제하지는 않습니다. 미납은 본인과 회장, 총무, 재무만 봅니다.</p>
    {terms.length > 1 && <form className="search"><label>회기<select name="term" defaultValue={t.term_id} key={t.term_id}>{terms.map((x) => <option key={x.term_id} value={x.term_id}>{x.label}{x.is_current ? ' 지금' : ''}</option>)}</select></label><button className="line" style={{ alignSelf: 'end' }}>보기</button></form>}
    {titles.length === 0 && <p className="card">{t.label} 회기에 청구한 회비가 없습니다.</p>}
    {titles.map((x) => { const l = all.filter((c) => c.title === x), got = sum(l, paid), want = sum(l, (c) => c.amount), n = l.filter((c) => paid(c) < c.amount).length;
      return <section className="card" key={x}><h2>{x}</h2><div className="bar" aria-hidden><i style={{ width: `${Math.round((got / want) * 100)}%` }} /></div><p>받은 돈 <b>{won(got)}</b> / {won(want)}</p><p className="sub">{n ? `${l.length}명 가운데 ${n}명이 덜 냈습니다.` : `${l.length}명 모두 냈습니다.`}</p><Link className="btn line full" href={url(x)}>회원별로 보기</Link></section>; })}
    {edit && <details className="card"><summary>회비 청구하기</summary><Form action={addDues} submit="청구하기"><input type="hidden" name="term" value={t.term_id} /><label>회비 이름<input name="title" maxLength={100} placeholder="예: 상반기 월회비" list="dues" required /></label><datalist id="dues">{titles.map((x) => <option key={x} value={x} />)}</datalist>
      <label>한 사람이 낼 금액<input name="amount" inputMode="numeric" placeholder="예: 300,000" required /></label><label>낼 날짜 (비워도 됨)<input name="due_on" type="date" /></label><PickMembers people={people} />
      <p className="sub">금액이 다른 회원은 따로 골라 같은 이름으로 한 번 더 청구하세요.</p></Form></details>}</>;
}
