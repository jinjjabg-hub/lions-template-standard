'use client';
import { savePhoto } from '@/app/actions';
import { Form, type Act } from '@/components/client';
import { MAX_FILE } from '@/lib/text';

/** 휴대폰 사진은 10MB가 넘기도 한다. 서버가 한 번에 받는 크기를 넘지 않게 휴대폰에서 먼저 줄인다. */
async function shrink(file: File) {
  try {
    const img = await createImageBitmap(file, { imageOrientation: 'from-image' }), k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); img.close();
    const small = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.88));
    return small ? new File([small], 'photo.jpg', { type: 'image/jpeg' }) : file;
  } catch { return file; } // 열 수 없는 사진은 서버가 까닭을 알려 준다
}
const send: Act = async (prev, fd) => {
  let f = fd.get('photo');
  if (f instanceof File && f.size > 1_000_000) { f = await shrink(f); fd.set('photo', f); }
  return f instanceof File && f.size > MAX_FILE ? { error: '사진이 너무 큽니다. 다른 사진을 골라 주세요.' } : savePhoto(prev, fd);
};
export const PhotoForm = () => <Form action={send} submit="사진 올리기"><label>사진 고르기<input type="file" name="photo" accept="image/jpeg,image/png,image/webp" /></label></Form>;
