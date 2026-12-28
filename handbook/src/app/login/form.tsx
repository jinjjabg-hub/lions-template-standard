'use client';
import { useActionState } from 'react';
import { otp, type OtpState } from '../actions';
import { Msg, Submit } from '@/components/client';

export function Otp({ token = '' }: { token?: string }) {
  const [r, run] = useActionState<OtpState, FormData>(otp, { step: 'phone' });
  return r.step === 'phone'
    ? <form action={run} key="phone"><input type="hidden" name="token" value={token} />
        <label>휴대폰 번호<input name="phone" type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="010-0000-0000" defaultValue={r.phone} required /></label>
        <Submit>인증번호 받기</Submit><Msg r={r} /></form>
    : <><form action={run} key="code"><input type="hidden" name="token" value={token} />
        <p>{r.phone}로 문자를 보냈습니다. 문자에 적힌 숫자 6자리를 넣어 주세요.</p>
        <label>인증번호<input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required autoFocus /></label>
        <Submit>확인</Submit><Msg r={r} /></form>
      <form action={run}><input type="hidden" name="token" value={token} /><div className="row">
        <Submit className="line grow" name="again" value="1">문자 다시 받기</Submit><Submit className="line grow" name="back" value="1">번호 고치기</Submit></div></form>
      <p className="sub">문자가 오지 않으면 번호가 맞는지 확인하고, 처음이라면 총무에게 초대 링크를 받아 주세요.</p></>;
}
