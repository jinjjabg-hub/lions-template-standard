import Link from 'next/link';
import { adminClub, db } from '@/lib/supabase';
import { Form } from '@/components/client';
import { Back } from '@/components/ui';
import { deleteDoc, saveDoc } from '@/app/actions';
export default async function Docs({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { club } = await adminClub(), { id } = await searchParams, t = (await db()).from('club_documents');
  const docs = (await t.select('*').eq('club_id', club.id).order('sort').order('title')).data ?? [], d = docs.find((x) => x.id === id);
  return <><Back href={d ? '/admin/docs' : '/admin'}>{d ? '클럽 자료' : '관리자 메뉴'}</Back><h1>{d ? '글 고치기' : '클럽 자료'}</h1>
    {!d && docs.length > 0 && <ul className="card list" style={{ gap: 0 }}>{docs.map((x) => <li key={x.id}><Link className="who" href={`/admin/docs?id=${x.id}`}><span><b>{x.title}</b><span className="sub">{x.category}</span></span></Link></li>)}</ul>}
    <section className="card">{!d && <h2>새 글 쓰기</h2>}<Form key={d?.id ?? 'new'} action={saveDoc}><input type="hidden" name="id" value={d?.id ?? ''} /><label>묶음<input name="category" defaultValue={d?.category} placeholder="예: 라이온스, 규정, 연혁" list="cats" /></label><datalist id="cats">{[...new Set(docs.map((x) => x.category))].map((c) => <option key={c} value={c} />)}</datalist>
      <label>제목<input name="title" defaultValue={d?.title} required /></label><label>내용<textarea name="body" rows={12} defaultValue={d?.body} required /></label><label>순서 (작은 숫자가 위)<input name="sort" inputMode="numeric" defaultValue={d?.sort ?? 100} /></label></Form>
      {d && <Form action={deleteDoc} submit="글 지우기" className="red full" confirm="이 글을 지울까요? 되돌릴 수 없습니다."><input type="hidden" name="id" value={d.id} /></Form>}</section></>;
}
