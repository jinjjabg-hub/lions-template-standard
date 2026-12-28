import { adminClub } from '@/lib/supabase';
import { Back } from '@/components/ui';
import { Import } from './form';
export default async function Page() {
  await adminClub();
  return <><Back href="/admin">관리자 메뉴</Back><h1>엑셀로 명단 올리기</h1>
    <section className="card"><h2>1. 양식에 적기</h2><p>첫 줄에 제목이 있으면 됩니다. 이름은 꼭 있어야 하고 나머지는 비워 두어도 됩니다.</p><a className="btn line full" href="/api/template" download>양식 내려받기</a>
      <p className="sub">올린 회원은 가입하기 전까지 이름과 직책만 보입니다. 배우자 정보는 본인 동의가 필요해 엑셀로 받지 않습니다.</p></section><Import /></>;
}
