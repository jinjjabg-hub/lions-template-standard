import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

// 로그인을 이어 주고, 로그인하지 않은 사람은 로그인 화면으로 보낸다.
// 무엇을 볼 수 있는지는 여기서 정하지 않는다. DB가 정한다.
export async function proxy(req: NextRequest) {
  let res = NextResponse.next({ request: req });
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list, headers) => {
        list.forEach((c) => req.cookies.set(c.name, c.value));
        res = NextResponse.next({ request: req });
        list.forEach((c) => res.cookies.set(c.name, c.value, c.options));
        Object.entries(headers ?? {}).forEach(([k, v]) => res.headers.set(k, v));
      },
    },
  });
  const { data } = await sb.auth.getClaims();
  if (!data?.claims && !/^\/(login|join\/|privacy|offline)/.test(req.nextUrl.pathname)) {
    if (req.nextUrl.pathname.startsWith('/api/')) return new NextResponse(null, { status: 401 });
    return NextResponse.redirect(new URL('/login', req.url));
  }
  return res;
}
export const config = { matcher: ['/((?!_next/|icon|apple-icon|manifest.webmanifest|sw.js).*)'] };
