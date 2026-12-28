import { redirect } from 'next/navigation';
import { db } from '@/lib/supabase';
import { Otp } from './form';
export default async function Login() {
  if ((await (await db()).auth.getClaims()).data?.claims) redirect('/');
  return <main className="plain"><div className="card"><h1>회원수첩</h1><p>비밀번호 없이 휴대폰 번호로 들어갑니다. 한 번 들어오면 다시 묻지 않습니다.</p><Otp /></div>
    <p className="sub">처음이신가요? 총무가 보낸 초대 링크를 눌러 주세요.</p></main>;
}
