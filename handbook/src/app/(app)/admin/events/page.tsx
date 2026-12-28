import { adminClub, call } from '@/lib/supabase';
import { Back } from '@/components/ui';
import { EventForm } from './form';
export default async function NewEvent({ searchParams }: { searchParams: Promise<{ copy?: string }> }) {
  await adminClub();
  const { copy } = await searchParams, e = copy && /^[0-9a-f-]{36}$/.test(copy) ? await call('event_detail', { p_event: copy }) : null;
  return <><Back href="/events">행사</Back><h1>행사 만들기</h1><section className="card">{e && <p className="sub">"{e.title}"의 장소와 안내 글을 가져왔습니다. 이름과 날짜를 새로 적어 주세요.</p>}<EventForm e={e ? { title: e.title, place: e.place, body: e.body } : undefined} /></section></>;
}
