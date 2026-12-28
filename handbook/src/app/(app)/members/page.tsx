import Link from 'next/link';
import { call, myClub } from '@/lib/supabase';
import { PersonRow, type Person } from '@/components/ui';
const PAGE = 100;
export default async function Members({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { q = '', by, industry, scope: want, page = '0' } = await searchParams, { me } = await myClub();
  const scope = want === 'linked' && me.has_links ? 'linked' : 'club', off = Math.max(0, Number(page) || 0) * PAGE;
  const kinds = by === 'industry' || industry ? await call<{ industry: string; members: number }[]>('list_industries', { p_scope: scope }) : [];
  const short = /^[\d -]+$/.test(q) && q.replace(/\D/g, '').length < 4 && q !== '';
  let list: Person[] = [], error = '';
  if (by !== 'industry' && !short) try { list = await call('search_members', { p_q: q, p_scope: scope, p_industry: industry ?? null, p_limit: PAGE, p_offset: off }); } catch (e) { error = (e as Error).message; }
  const url = (x: Record<string, string>) => '/members?' + new URLSearchParams({ ...(q && { q }), ...(industry && { industry }), ...(scope !== 'club' && { scope }), ...x });
  return <>
    <h1>회원 찾기</h1>
    <form className="search" action="/members"><input type="search" name="q" defaultValue={q} key={q} aria-label="회원 찾기" placeholder="이름, ㄱㅁㅅ, 끝 4자리" enterKeyHint="search" /><button className="main">찾기</button>{scope !== 'club' && <input type="hidden" name="scope" value={scope} />}</form>
    {me.has_links && <nav className="chips" aria-label="찾을 범위">{[['club', '우리 클럽'], ['linked', '연결 클럽']].map(([k, t]) => <Link key={k} href={`/members?scope=${k}${q && `&q=${encodeURIComponent(q)}`}`} aria-current={scope === k ? 'true' : undefined}>{t}</Link>)}</nav>}
    {kinds.length > 0 && <nav className="chips" aria-label="업종">{kinds.map((k) => <Link key={k.industry} href={`/members?industry=${encodeURIComponent(k.industry)}`} aria-current={industry === k.industry ? 'true' : undefined}>{k.industry} {k.members}</Link>)}</nav>}
    {by === 'industry' ? <p className="sub">{kinds.length ? '업종을 고르면 회원이 나옵니다.' : '아직 업종을 적은 회원이 없습니다.'}</p>
      : short ? <p className="card">번호로 찾으려면 끝 4자리를 넣어 주세요.</p> : error ? <p className="msg err">{error}</p>
      : list.length ? <><ul className="card list" style={{ gap: 0 }}>{list.map((p) => <PersonRow key={p.person_id} p={p} />)}</ul>
        <div className="row">{off > 0 && <Link className="btn line grow" href={url({ page: String(off / PAGE - 1) })}>앞 사람들</Link>}{list.length === PAGE && <Link className="btn line grow" href={url({ page: String(off / PAGE + 1) })}>더 보기</Link>}</div></>
      : <div className="card"><p><b>찾는 회원이 없습니다.</b></p><p className="sub">이름 일부나 초성으로 다시 찾아 보세요. 번호를 공개하지 않은 회원은 끝 4자리로 나오지 않습니다.</p></div>}
  </>;
}
