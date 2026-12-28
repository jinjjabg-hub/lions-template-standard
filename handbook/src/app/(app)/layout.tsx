import Link from 'next/link';
import { Tabs } from '@/components/client';
import { whoami } from '@/lib/supabase';
export default async function Layout({ children }: { children: React.ReactNode }) {
  const me = await whoami(), club = me.clubs[0];
  return <><header className="top"><div><Link href="/">{club?.name ?? '회원수첩'}</Link>{club && <Link className="me" href="/me">내 정보</Link>}</div></header>
    <main>{children}</main>{club && <Tabs />}</>;
}
