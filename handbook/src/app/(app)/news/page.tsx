import Link from 'next/link';
import { db, myClub } from '@/lib/supabase';
import { KINDS, fmtTime } from '@/lib/text';
export default async function News({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const { club, admin } = await myClub(), kind = (await searchParams).kind as keyof typeof KINDS | undefined;
  let q = (await db()).from('notices').select('id,kind,title,created_at').eq('club_id', club.id).order('created_at', { ascending: false }).limit(100);
  if (kind && kind in KINDS) q = q.eq('kind', kind);
  const list = (await q).data ?? [];
  return <><h1>소식</h1>{admin && <Link className="btn main full" href="/admin/news">소식 쓰기</Link>}
    <nav className="chips" aria-label="소식 종류">{[['', '모두'], ...Object.entries(KINDS)].map(([k, t]) => <Link key={k} href={k ? `/news?kind=${k}` : '/news'} aria-current={(kind ?? '') === k ? 'true' : undefined}>{t}</Link>)}</nav>
    {list.length ? <ul className="card list" style={{ gap: 0 }}>{list.map((n) => <li key={n.id}><Link className="who" href={`/news/${n.id}`}><span><b>{n.title}</b><span className="sub">{KINDS[n.kind as keyof typeof KINDS]} · {fmtTime(n.created_at)}</span></span></Link></li>)}</ul> : <p className="card">아직 소식이 없습니다.</p>}</>;
}
