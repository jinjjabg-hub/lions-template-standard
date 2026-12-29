'use client';
import { saveSpousePhoto, savePhoto } from '@/app/actions';
import { Form, type Act } from '@/components/client';
import { shrink } from '@/lib/shrink';
import { MAX_FILE } from '@/lib/text';

const send = (save: Act): Act => async (prev, fd) => {
  let f = fd.get('photo');
  if (f instanceof File && f.size) { f = await shrink(f); fd.set('photo', f); }
  return f instanceof File && f.size > MAX_FILE ? { error: '사진이 너무 큽니다. 다른 사진을 골라 주세요.' } : save(prev, fd);
};
const mine = send(savePhoto), spouse = send(saveSpousePhoto);
export const PhotoForm = () => <Form action={mine} submit="사진 올리기"><label>사진 고르기<input type="file" name="photo" accept="image/jpeg,image/png,image/webp" /></label></Form>;
export const SpousePhotoForm = () => <Form action={spouse} submit="배우자 사진 올리기"><label>배우자 사진 고르기<input type="file" name="photo" accept="image/jpeg,image/png,image/webp" /></label>
  <label className="check"><input type="checkbox" name="consented" /><span>배우자에게 사진을 올려도 된다는 동의를 받았습니다</span></label></Form>;
