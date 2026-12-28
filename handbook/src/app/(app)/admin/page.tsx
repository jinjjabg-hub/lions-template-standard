import Link from 'next/link';
import { after } from 'next/server';
import { adminClub, call, emptyTrash } from '@/lib/supabase';
export default async function Admin() {
  const { club } = await adminClub(), wait = (await call<unknown[]>('list_signups', { p_club: club.id })).length;
  after(emptyTrash); // 매일 지워진 회원의 사진 파일 정리
  const M = [['/admin/signup', '초대와 가입 승인', wait ? `기다리는 신청 ${wait}건` : '초대 링크 만들기'], ['/admin/members', '회원 명단', '더하기, 고치기, 퇴회'], ['/admin/import', '엑셀로 명단 올리기', '올리기 전에 미리 봅니다'],
    ['/admin/officers', '임원과 관리 권한', '이번 회기 직책'], ['/admin/docs', '클럽 자료', '윤리강령, 헌장, 연혁'], ['/admin/club', '클럽 정보', '사무국, 모임, 회비 계좌'], ['/admin/log', '관리 기록', '누가 언제 무엇을 했는지']];
  return <><h1>관리자 메뉴</h1><ul className="card list" style={{ gap: 0 }}>{M.map(([h, t, d]) => <li key={h}><Link className="who" href={h}><span><b>{t}</b><span className="sub">{d}</span></span></Link></li>)}</ul></>;
}
