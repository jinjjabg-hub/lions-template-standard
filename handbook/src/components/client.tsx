'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useActionState, useEffect, useState, type ReactNode } from 'react';
import { useFormStatus } from 'react-dom';

type Result = { ok?: string; error?: string } | null;
export type Act = (prev: Result, fd: FormData) => Promise<Result>;

export function Sw() {
  useEffect(() => { if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') navigator.serviceWorker.register('/sw.js').catch(() => {}); }, []);
  return null;
}
export function Tabs() {
  const p = usePathname();
  return <nav className="tabs" aria-label="메뉴"><ul>{[['/', '홈'], ['/members', '회원'], ['/org', '조직'], ['/events', '행사']].map(([h, t]) =>
    <li key={h}><Link href={h} aria-current={(h === '/' ? p === '/' : p.startsWith(h)) ? 'page' : undefined}>{t}</Link></li>)}</ul></nav>;
}
export function Submit({ children, className = 'main full', ...rest }: { children: ReactNode; className?: string; name?: string; value?: string }) {
  const { pending } = useFormStatus();
  return <button className={className} disabled={pending} {...rest}>{pending ? '잠시만요…' : children}</button>;
}
export const Msg = ({ r }: { r: Result }) => <div role="status">{r?.error ? <p className="msg err">{r.error}</p> : r?.ok ? <p className="msg ok">{r.ok}</p> : null}</div>;

/** 서버 작업을 부르고 결과를 바로 아래에 보여주는 양식. confirm을 주면 한 번 더 묻는다. */
export function Form({ action, children, submit = '저장하기', className, confirm }: { action: Act; children?: ReactNode; submit?: ReactNode; className?: string; confirm?: string }) {
  const [r, run] = useActionState(action, null);
  const [ask, setAsk] = useState(false);
  // React는 작업 뒤에 양식을 비운다. 오류가 나도 적은 내용이 사라지지 않게 막는다.
  return <form action={run} onReset={(e) => e.preventDefault()}>
    {children}
    {confirm && !ask ? <button type="button" className={className ?? 'main full'} onClick={() => setAsk(true)}>{submit}</button>
      : confirm ? <div className="card" style={{ background: 'var(--bg)' }}><p><b>{confirm}</b></p><div className="row"><Submit className="red grow">{submit}</Submit><button type="button" className="line grow" onClick={() => setAsk(false)}>그만두기</button></div></div>
      : <Submit className={className}>{submit}</Submit>}
    <Msg r={r} />
  </form>;
}
export function Copy({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return <button type="button" className="line full" onClick={async () => { try { await navigator.clipboard.writeText(text); setDone(true); } catch { setDone(false); } }}>{done ? '복사했습니다' : label}</button>;
}
/** 고르면 바로 저장되는 선택 칸 */
export function AutoSelect({ name, label, value, options, action, hidden }: { name: string; label: string; value: string; options: [string, string][]; action: Act; hidden: Record<string, string> }) {
  const [r, run, busy] = useActionState(action, null);
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value, r]);
  return <form action={run} onReset={(e) => e.preventDefault()} style={{ gap: 6 }}>
    {Object.entries(hidden).map(([k, x]) => <input key={k} type="hidden" name={k} value={x} />)}
    <label>{label}<select name={name} value={v} disabled={busy} onChange={(e) => { setV(e.target.value); const f = e.target.form!; setTimeout(() => f.requestSubmit()); }}>{options.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
    <Msg r={r} />
  </form>;
}
