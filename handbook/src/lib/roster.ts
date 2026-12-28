// 엑셀 명단을 읽어 미리보기를 만든다. 종이 수첩 표기("1958.3.9.(음)", "1982년 12월")도 알아듣는다.
export type Row = Record<string, string>;
export type Preview = { line: number; row: Row; errors: string[]; warnings: string[] };

export const COLUMNS: [key: string, label: string, sample: string, aliases: string[]][] = [
  ['name', '이름', '홍길동', ['성명', '회원명']],
  ['phone', '휴대폰', '010-0000-0000', ['휴대폰번호', '핸드폰', '연락처', '휴대전화']],
  ['name_hanja', '한자 이름', '洪吉童', ['한문', '한자']],
  ['name_en', '영문 이름', 'HONG, GIL-DONG', ['영문']],
  ['birth_date', '생년월일', '1960.5.17.(음)', ['생일']],
  ['member_type', '회원 구분', '정회원', ['구분', '회원종류']],
  ['titles', '직책', '이사, 국제친선 위원장', ['LC직책', '클럽직책']],
  ['joined_on', '입회일', '2010년 3월', ['입회년도', '입회연도', '입회년월']],
  ['sponsor_name', '스폰서', '김추천', ['추천인']],
  ['company', '사업장', '길동상사 대표', ['상호', '회사', '근무처']],
  ['industry', '업종', '제조', []],
  ['work_address', '사업장 주소', '부산시 ○○구 ○○로 1', ['근무처주소', '회사주소']],
  ['work_phone', '사업장 전화', '051-000-0000', ['근무처전화', '회사전화', '전화']],
  ['work_fax', '팩스', '', ['FAX', '전화/FAX']],
  ['email', '이메일', 'gildong@example.com', ['e-mail', 'email', '메일']],
  ['home_address', '집 주소', '', ['자택주소', '자택', '주소']],
  ['home_phone', '집 전화', '', ['자택전화']],
  ['paper_consent_on', '종이 동의서 받은 날', '2026-12-01', ['종이동의', '동의일', '동의서']],
];
const squash = (s: string) => s.replace(/[\s*()·_-]/g, '').toLowerCase();
const byHeader = new Map(COLUMNS.flatMap(([k, l, , a]) => [l, ...a].map((x) => [squash(x), k] as const)));

export const normPhone = (s: string) => {
  let d = s.replace(/\D/g, '');
  if (d.startsWith('82')) d = '0' + d.slice(2).replace(/^0/, '');
  if (/^1[016789]\d{7,8}$/.test(d)) d = '0' + d; // 엑셀이 맨 앞 0을 지운 번호
  return d;
};
export function parseDate(s: string): string | null {
  const m = s.match(/^\s*(\d{4})\s*[.\-/년]\s*(\d{1,2})?\s*[.\-/월]?\s*(\d{1,2})?/) ?? s.match(/^\s*(\d{4})(\d{2})(\d{2})\s*$/) ?? s.match(/^\s*(\d{4})\s*$/);
  if (!m) return null;
  const [y, mo, d] = [+m[1], +(m[2] ?? 1), +(m[3] ?? 1)];
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (y < 1900 || y > 2100 || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
  return t.toISOString().slice(0, 10);
}

/** 첫 줄이 제목인 표를 받아 줄마다 문제를 찾는다. existing: 이미 우리 클럽에 있는 번호 */
export function preview(table: string[][], existing: Set<string>): { rows: Preview[]; unknown: string[]; missing: boolean } {
  const h = table.findIndex((r) => r.some((c) => byHeader.get(squash(c)) === 'name'));
  if (h < 0) return { rows: [], unknown: [], missing: true };
  const keys = table[h].map((c) => byHeader.get(squash(c)));
  const unknown = table[h].filter((c, i) => c.trim() && !keys[i]);
  const seen = new Map<string, number>();
  const rows = table.slice(h + 1).flatMap((cells, i) => {
    if (!cells.some((c) => c.trim())) return [];
    const line = h + 2 + i, row: Row = {}, errors: string[] = [], warnings: string[] = [];
    keys.forEach((k, j) => { const v = (cells[j] ?? '').trim(); if (k && v && !row[k]) row[k] = v; });
    if (!row.name) errors.push('이름이 없습니다');
    if (row.phone) {
      const p = normPhone(row.phone);
      if (!/^01[016789]\d{7,8}$/.test(p)) errors.push(`휴대폰 번호가 틀렸습니다 (${row.phone})`);
      else {
        if (existing.has(p)) errors.push('이미 명단에 있는 번호입니다');
        else if (seen.has(p)) errors.push(`${seen.get(p)}번째 줄과 번호가 겹칩니다`);
        else seen.set(p, line);
        row.phone = p;
      }
    } else warnings.push('휴대폰 번호가 없습니다');
    if (row.birth_date) {
      row.birth_lunar = String(/음/.test(row.birth_date));
      const d = parseDate(row.birth_date);
      if (d) row.birth_date = d; else { warnings.push(`생년월일을 읽지 못해 비워 둡니다 (${row.birth_date})`); delete row.birth_date; delete row.birth_lunar; }
    }
    for (const [k, label] of [['joined_on', '입회일'], ['paper_consent_on', '동의서 날짜']] as const) if (row[k]) {
      const d = parseDate(row[k]);
      if (d) row[k] = d; else { warnings.push(`${label}을 읽지 못해 비워 둡니다 (${row[k]})`); delete row[k]; }
    }
    if (row.member_type && !['정회원', '자유회원', '명예회원', '우대회원', '평생회원', '원로회원'].includes(row.member_type)) {
      warnings.push(`회원 구분을 몰라 정회원으로 넣습니다 (${row.member_type})`); delete row.member_type;
    }
    return [{ line, row, errors, warnings }];
  });
  return { rows, unknown, missing: false };
}
