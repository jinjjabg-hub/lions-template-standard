import Link from 'next/link';
import { fmtPhone } from '@/lib/text';

export const Face = ({ id, name, has, big }: { id?: string | null; name: string; has?: boolean; big?: boolean }) => has && id
  ? <img className={'face' + (big ? ' big' : '')} src={`/api/photo/${id}`} alt={big ? `${name} 사진` : ''} loading="lazy" />
  : <span className={'face' + (big ? ' big' : '')} aria-hidden>{name.slice(0, 1)}</span>;

export const Call = ({ phone, name }: { phone: string; name: string }) => <a className="call" href={`tel:${phone}`} aria-label={`${name}님께 전화하기 ${fmtPhone(phone)}`}>
  <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.600 21 3 13.400 3 4c0-.6.4-1 1-1h3.500c.6 0 1 .4 1 1 0 1.300.2 2.500.6 3.600.1.3 0 .7-.2 1z" /></svg></a>;

export type Person = { person_id: string; name: string; title?: string | null; club_name?: string; company?: string | null; industry?: string | null; phone?: string | null; has_photo?: boolean; joined?: boolean; rel?: string };
export const PersonRow = ({ p }: { p: Person }) => <li>
  <Link className="who" href={`/members/${p.person_id}`} prefetch={false}><Face id={p.person_id} name={p.name} has={p.has_photo} />
    <span><b>{p.name}</b>{p.title && <span className="sub">{p.title}</span>}{(p.company || p.industry) && <span className="sub">{[p.company, p.industry].filter(Boolean).join(' · ')}</span>}
      {p.rel && !['self', 'club'].includes(p.rel) && <span className="sub">{p.club_name}</span>}{p.joined === false && !p.phone && <span className="sub">아직 가입 전</span>}</span></Link>
  {p.phone && <Call phone={p.phone} name={p.name} />}
</li>;
export const Info = ({ rows }: { rows: [string, React.ReactNode][] }) => <dl>{rows.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
export const Back = ({ href, children }: { href: string; children: string }) => <p><Link href={href} className="btn line small">← {children}</Link></p>;
