import type { Metadata, Viewport } from 'next';
import '@fontsource/noto-sans-kr/400.css';
import '@fontsource/noto-sans-kr/500.css';
import '@fontsource/noto-sans-kr/700.css';
import './globals.css';
import { Sw } from '@/components/client';

export const metadata: Metadata = { title: '회원수첩', robots: { index: false, follow: false }, appleWebApp: { capable: true, title: '회원수첩' }, formatDetection: { telephone: false } };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#14315E' };
export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="ko"><body>{process.env.TRIAL === '1' && <p className="trial">시험용입니다. 회원은 모두 지어낸 사람입니다. 실제 정보를 넣거나 전화를 걸지 마세요.</p>}{children}<Sw /></body></html>;
}
