export type Target = { id: string; name: string; has: boolean };
export type Matched = { index: number; file: string; id: string; why: '' | 'couple' | 'none' | 'many' | 'twice' };

/** 파일 이름을 회원 이름과 맞춘다. "홍길동.jpg", "홍길동L(2).png", "홍길동(길동이).jpg"를 읽고, "홍길동-배우자.jpg"는 뺀다. */
export function matchPhotos(files: string[], people: Target[]): Matched[] {
  const rows = files.map((f, index) => {
    // 맥에서 온 파일 이름은 한글이 자모로 풀려 있다
    const file = f.normalize('NFC').split(/[\\/]/).pop()!, base = file.replace(/\.[^.]+$/, '').trim(), words = [...base.matchAll(/[가-힣]{2,}/g)].map((m) => m[0]);
    if (/[가-힣)]\s*[-&+_,]\s*[가-힣]/.test(base)) return { index, file, id: '', why: 'couple' as const, len: base.length };
    const hit = people.filter((p) => words.includes(p.name.replace(/\s/g, '')));
    return { index, file, id: hit.length === 1 ? hit[0].id : '', why: hit.length === 1 ? '' as const : hit.length ? 'many' as const : 'none' as const, len: base.length };
  });
  // 한 사람 사진이 둘이면 이름이 짧은 쪽("홍길동"이 "홍길동L(2)"보다 먼저)을 쓴다
  const best = new Map<string, number>();
  for (const r of rows) if (r.id && !(rows[best.get(r.id) ?? -1]?.len <= r.len)) best.set(r.id, r.index);
  return rows.map(({ len: _, ...r }) => (r.id && best.get(r.id) !== r.index ? { ...r, id: '', why: 'twice' } : r));
}
