import { notFound } from 'next/navigation';
import { db } from '@/lib/supabase';
import { Back } from '@/components/ui';
import { fmtDate } from '@/lib/text';
export default async function Doc({ params }: { params: Promise<{ id: string }> }) {
  const { data: d } = await (await db()).from('club_documents').select('*').eq('id', (await params).id).maybeSingle();
  if (!d) notFound();
  return <><Back href="/club">클럽 자료</Back><article className="card"><h1>{d.title}</h1><p className="body">{d.body}</p><p className="sub">{fmtDate(d.updated_at)}에 고침</p></article></>;
}
