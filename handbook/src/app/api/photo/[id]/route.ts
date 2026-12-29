import { call, photos } from '@/lib/supabase';

// 볼 때마다 DB에 "이 사람이 이 사진을 볼 수 있나"를 묻는다. 저장해 두지 않는다.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const path = /^[0-9a-f-]{36}$/.test(id) ? await call<string | null>(new URL(req.url).searchParams.has('spouse') ? 'spouse_photo_path' : 'photo_path', { p_person: id }) : null;
  const file = path ? (await photos().download(path)).data : null;
  if (!file) return new Response(null, { status: 404 });
  return new Response(file, { headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'private, no-store' } });
}
