import { adminClub, call } from '@/lib/supabase';
import { Back } from '@/components/ui';
import { ACTIONS, fmtTime } from '@/lib/text';
export default async function Log() {
  const { club } = await adminClub(), list = await call<any[]>('list_audit', { p_club: club.id });
  return <><Back href="/admin">관리자 메뉴</Back><h1>관리 기록</h1><p className="sub">최근 100건입니다. 2년이 지나면 지워집니다.</p>
    <ul className="card list" style={{ gap: 0 }}>{list.map((x, i) => <li key={i}><span><b>{ACTIONS[x.action] ?? x.action}</b>{x.target && ` · ${x.target}`}{x.detail && x.action !== 'grant_role' && x.action !== 'revoke_role' && ` · ${x.detail}`}<span className="sub" style={{ display: 'block' }}>{x.who}, {fmtTime(x.at)}</span></span></li>)}</ul></>;
}
