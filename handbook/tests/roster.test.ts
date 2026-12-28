import { expect, it } from 'vitest';
import { normPhone, parseDate, preview } from '../src/lib/roster';
it('종이 수첩의 날짜 표기를 읽는다', () => {
  expect(['1958.3.9.(음)', '1982년 12월', '2010-03-01', '1960. 5. 17', '19600517', '2009년', '2.30', '1959.2.29.(음)', '날짜'].map(parseDate))
    .toEqual(['1958-03-09', '1982-12-01', '2010-03-01', '1960-05-17', '1960-05-17', '2009-01-01', null, null, null]);
});
it('엑셀이 0을 지운 번호도 살린다', () => expect(['1012345678', '+82 10-1234-5678', '010 1234 5678'].map(normPhone)).toEqual(Array(3).fill('01012345678')));
it('겹치거나 틀린 줄을 몇 번째 줄인지와 함께 알려준다', () => {
  const r = preview([['2026 명단'], ['성명', '핸드폰', '생년월일', '혈액형'], ['가', '010-0000-0001', '1958.3.9.(음)'], ['나', '010-0000-0001'], ['다', '010-12'], ['', '010-0000-0003'], [''], ['라', '010-0000-0009'], ['마', '']], new Set(['01000000009']));
  expect(r.unknown).toEqual(['혈액형']);
  expect(r.rows.map((x) => [x.line, x.errors.length, x.warnings.length])).toEqual([[3, 0, 0], [4, 1, 0], [5, 1, 0], [6, 1, 0], [8, 1, 0], [9, 0, 1]]);
  expect(r.rows[0].row).toEqual({ name: '가', phone: '01000000001', birth_date: '1958-03-09', birth_lunar: 'true' });
  expect(r.rows[1].errors[0]).toContain('3번째 줄');
  expect(preview([['번호']], new Set()).missing).toBe(true);
});
