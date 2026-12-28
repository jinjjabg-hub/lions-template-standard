import Link from 'next/link';
import { call, db } from '@/lib/supabase';
import { Form } from '@/components/client';
import { join } from '@/app/actions';
import { Otp } from '@/app/login/form';
export default async function Join({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params, club = await call<string | null>('invite_info', { p_token: token });
  if (!club) return <main className="plain"><div className="card"><h1>초대 링크가 끝났습니다</h1><p>총무에게 새 링크를 받아 주세요. 이미 가입했다면 바로 들어갈 수 있습니다.</p><Link className="btn full" href="/login">들어가기</Link></div></main>;
  const inside = !!(await (await db()).auth.getClaims()).data?.claims;
  return <main className="plain"><div className="card"><h1>{club} 회원수첩</h1>
    {!inside ? <><p>명단에 있는 내 휴대폰 번호를 넣어 주세요. 문자로 확인합니다.</p><Otp token={token} /></>
      : <><p>휴대폰 확인이 끝났습니다. 이름을 넣고 안내를 읽어 주세요.</p>
        <Form action={join} submit="가입하기"><input type="hidden" name="token" value={token} />
          <label>이름<input name="name" autoComplete="name" required /></label>
          <div className="card" style={{ background: 'var(--bg)' }}><h2>개인정보 안내</h2>
            <p><b>모으는 것</b><br />이름, 휴대폰, 사진, 생일, 사업장, 주소. 이름과 휴대폰 말고는 비워 두어도 됩니다.</p>
            <p><b>쓰는 곳</b><br />회원끼리 찾아 연락하고, 임원 명단과 행사, 회비를 관리합니다.</p>
            <p><b>보는 사람</b><br />처음에는 우리 클럽 회원만 봅니다. 집 주소는 나만 봅니다. 항목마다 내가 바꿀 수 있습니다.</p>
            <p><b>보관</b><br />퇴회하면 바로 숨기고 30일 뒤에 지웁니다. 이름, 직책, 회기는 클럽 연혁으로 남습니다.</p>
            <p>다른 클럽에는 보이지 않습니다. 나중에 보여주려면 따로 묻습니다.</p>
            <p><Link href="/privacy">개인정보처리방침 읽기</Link></p></div>
          <label className="check"><input type="checkbox" name="agree" required /><span>안내를 읽었고 동의합니다. (필수)</span></label></Form></>}
  </div></main>;
}
