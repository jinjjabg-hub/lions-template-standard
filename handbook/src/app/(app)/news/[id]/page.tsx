import Link from 'next/link';
import { notFound } from 'next/navigation';
import { call, db, myClub } from '@/lib/supabase';
import { Form } from '@/components/client';
import { Back, PersonRow } from '@/components/ui';
import { removeNotice } from '@/app/actions';
import { KINDS, fmtTime } from '@/lib/text';
export default async function One({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ note?: string }> }) {
  const { club, admin } = await myClub(), { id } = await params, note = (await searchParams).note?.slice(0, 200);
  const { data: n } = await (await db()).from('notices').select('*').eq('id', id).maybeSingle();
  if (!n) notFound();
  const who = n.about_person ? await call('member_card', { p_person: n.about_person }) : null, mine = admin && n.club_id === club.id;
  return <><Back href="/news">소식</Back>{note && <p className="msg ok">소식을 올렸습니다. {note}</p>}
    <article className="card"><p><span className="tag">{KINDS[n.kind as keyof typeof KINDS]}</span></p><h1>{n.title}</h1>{n.body && <p className="body">{n.body}</p>}<p className="sub">{fmtTime(n.created_at)}</p></article>
    {who && <section className="card"><h2>관련 회원</h2><ul className="list"><PersonRow p={who} /></ul></section>}
    {mine && <><Link className="btn line full" href={`/admin/news?id=${id}`}>소식 고치기</Link><Form action={removeNotice} submit="소식 지우기" className="red full" confirm="이 소식을 지울까요? 되돌릴 수 없습니다."><input type="hidden" name="id" value={id} /></Form></>}</>;
}
