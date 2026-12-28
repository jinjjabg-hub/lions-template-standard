'use client';
import { useActionState, type ReactNode } from 'react';
import { Submit } from '@/components/client';
/** "고치기"를 눌러야 서버에서 자세한 정보를 가져온다. 화면을 여는 것만으로는 기록이 남지 않는다. */
export function Open({ load }: { load: () => Promise<ReactNode> }) {
  const [ui, run] = useActionState<ReactNode, FormData>(() => load(), null);
  return ui ? <>{ui}</> : <form action={run}><p>생년월일과 집 주소처럼 본인이 비공개로 둔 항목까지 열립니다. 연 사람과 시간이 기록되고 본인도 볼 수 있습니다.</p><Submit>열어서 고치기</Submit></form>;
}
