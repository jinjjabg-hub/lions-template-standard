'use client';
import { useActionState, useEffect, useState } from 'react';
import { makeInvite, type InviteState } from '@/app/actions';
import { Copy, Msg, Submit } from '@/components/client';
export function Invite({ club, until }: { club: string; until: string | null }) {
  const [r, run] = useActionState<InviteState, FormData>(makeInvite, null), [origin, setOrigin] = useState('');
  useEffect(() => setOrigin(location.origin), []);
  const link = r?.token && `${origin}/join/${r.token}`;
  return <form action={run}>
    {link ? <><p className="msg ok">새 링크를 만들었습니다. 7일 동안 쓸 수 있습니다.</p><p className="body" style={{ wordBreak: 'break-all' }}>{link}</p><Copy label="단톡방에 붙일 글 복사하기" text={`${club} 회원수첩입니다. 아래 링크를 누르고 휴대폰 번호로 가입해 주세요.\n${link}`} /><p className="sub">이 화면을 나가면 링크를 다시 볼 수 없습니다. 그때는 새로 만들어 주세요.</p></>
      : <><p>{until ? `지금 쓰는 링크가 ${until}까지 열려 있습니다. 새로 만들면 예전 링크는 닫힙니다.` : '열려 있는 초대 링크가 없습니다.'}</p><Submit>초대 링크 만들기</Submit></>}
    {(until || link) && <Submit className="line full" name="close" value="1">링크 닫기</Submit>}<Msg r={r?.token ? null : r} />
  </form>;
}
