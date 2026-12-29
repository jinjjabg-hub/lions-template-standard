'use client';
import { savePhoto } from '@/app/actions';
import { Form, type Act } from '@/components/client';
import { shrink } from '@/lib/shrink';
import { MAX_FILE } from '@/lib/text';

const send: Act = async (prev, fd) => {
  let f = fd.get('photo');
  if (f instanceof File && f.size) { f = await shrink(f); fd.set('photo', f); }
  return f instanceof File && f.size > MAX_FILE ? { error: '사진이 너무 큽니다. 다른 사진을 골라 주세요.' } : savePhoto(prev, fd);
};
export const PhotoForm = () => <Form action={send} submit="사진 올리기"><label>사진 고르기<input type="file" name="photo" accept="image/jpeg,image/png,image/webp" /></label></Form>;
