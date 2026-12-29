import { expect, it } from 'vitest';
import { matchPhotos } from '../src/lib/photos';
const people = ['가나다', '라마바', '사아자', '사아자', '차카타'].map((name, i) => ({ id: String(i), name, has: false, has_spouse: false }));
const run = (...f: string[]) => matchPhotos(f, people).map((r) => r.id || r.why);
it('파일 이름에서 회원을 찾는다', () => {
  expect(run('가나다.jpg', '라마바L(2).PNG', '옛이름(차카타).jpg')).toEqual(['0', '1', '4']);
  expect(run('가나다.jpg'.normalize('NFD'))).toEqual(['0']);
});
it('배우자 사진은 회원과 배우자 이름을 나눠 읽는다', () => {
  const r = matchPhotos(['가나다-하하하.jpg', '가나다.jpg', '옛이름(차카타)-호호.png', '라마바L - 히히히(2).jpg', '몰라요-후후후.jpg'], people);
  expect(r.map((x) => [x.id, x.spouse, x.why])).toEqual([['0', '하하하', ''], ['0', '', ''], ['4', '호호', ''], ['1', '히히히', ''], ['', '후후후', 'none']]);
});
it('모르는 이름, 같은 이름은 저절로 넣지 않는다', () => expect(run('IMG_1.jpg', '가나다라.jpg', '사아자.jpg')).toEqual(['none', 'none', 'many']));
it('한 회원의 사진이 둘이면 이름만 있는 파일을 쓴다', () => { expect(run('가나다L(2).jpg', '가나다.jpg')).toEqual(['twice', '0']); expect(run('가나다.jpg', '가나다.png')).toEqual(['0', 'twice']); });
