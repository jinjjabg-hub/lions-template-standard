import Link from 'next/link';
import { call, whoami } from '@/lib/supabase';
import { logout } from '@/app/actions';
export default async function Home() {
  const me = await whoami(), club = me.clubs[0];
  if (!club) return <div className="card"><h1>{me.pending ? '총무의 승인을 기다리고 있습니다' : '아직 들어간 클럽이 없습니다'}</h1>
    <p>{me.pending ? `${me.pending} 총무가 확인하면 바로 쓸 수 있습니다. 명단에 적힌 번호나 이름과 달라서 한 번 더 확인합니다.` : '총무가 보낸 초대 링크를 눌러 주세요.'}</p>
    <Link className="btn full" href="/">다시 확인하기</Link><form action={logout}><button className="line full">나가기</button></form></div>;
  const admin = club.roles.some((r) => r !== 'treasurer'), wait = admin ? (await call<unknown[]>('list_signups', { p_club: club.id })).length : 0;
  return <>
    <div className="card"><h1>누구를 찾으세요?</h1>
      <form className="search" action="/members"><input type="search" name="q" aria-label="회원 찾기" placeholder="이름, ㄱㅁㅅ, 끝 4자리" enterKeyHint="search" /><button className="main">찾기</button></form></div>
    <nav className="quick" aria-label="바로가기"><Link href="/members">우리 클럽</Link><Link href="/org">임원</Link><Link href="/members?by=industry">업종 찾기</Link><Link href="/club">클럽 자료</Link></nav>
    {admin && <Link className="btn line full" href="/admin">관리자 메뉴{wait > 0 && <span className="tag y" style={{ marginLeft: 10 }}>가입 신청 {wait}건</span>}</Link>}
  </>;
}
