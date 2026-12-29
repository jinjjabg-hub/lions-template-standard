import { adminClub, call } from '@/lib/supabase';
import { Back } from '@/components/ui';
import type { Target } from '@/lib/photos';
import { Photos } from './form';
export default async function Page() {
  const { club } = await adminClub(), people = await call<Target[]>('photo_targets', { p_club: club.id });
  return <><Back href="/admin">관리자 메뉴</Back><h1>회원 사진 올리기</h1>
    <section className="card"><p>파일 이름이 회원 이름이면 저절로 짝을 맞춥니다. 예: <b>홍길동.jpg</b>, 배우자 사진은 <b>홍길동-배우자이름.jpg</b></p><p>압축 파일은 먼저 풀고, 사진을 모두 골라 주세요.</p>
      <p className="sub">올린 사진은 회원이 가입한 뒤부터 우리 클럽 회원에게 보이고, 본인이 언제든 바꾸거나 가릴 수 있습니다.</p></section><Photos people={people} /></>;
}
