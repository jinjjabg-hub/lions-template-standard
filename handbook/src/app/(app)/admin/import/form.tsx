'use client';
import { useActionState } from 'react';
import { commitRoster, readRoster, type ImportState } from '@/app/actions';
import { Form, Msg, Submit } from '@/components/client';
import { fmtPhone, MAX_FILE } from '@/lib/text';
// 서버가 받지 못할 만큼 크면 보내기 전에 알린다
const read = async (prev: ImportState, fd: FormData): Promise<ImportState> => ((fd.get('file') as File).size > MAX_FILE ? { error: '파일이 너무 큽니다. 엑셀 안의 사진을 지우고 다시 올려 주세요.' } : readRoster(prev, fd));
export function Import() {
  const [r, run] = useActionState<ImportState, FormData>(read, null);
  const good = r?.rows?.filter((x) => !x.errors.length) ?? [], bad = r?.rows?.filter((x) => x.errors.length) ?? [], warn = good.filter((x) => x.warnings.length);
  return <><form className="card" action={run}><h2>2. 파일 고르기</h2><label>엑셀 파일<input type="file" name="file" accept=".xlsx" required /></label><Submit className="full">미리보기</Submit><p className="sub">미리보기만으로는 아무것도 저장하지 않습니다.</p><Msg r={r?.rows ? null : r} /></form>
    {r?.rows && <section className="card"><h2>3. 확인하고 올리기</h2><p><b>{good.length}명</b>을 올릴 수 있고, <b>{bad.length}줄</b>은 고쳐야 합니다.</p>
      {!!r.unknown?.length && <p className="sub">알 수 없는 칸은 넣지 않습니다: {r.unknown.join(', ')}</p>}
      {bad.length > 0 && <><h2>고쳐야 할 줄</h2><ul className="list">{bad.map((x) => <li key={x.line}><span><b>{x.line}번째 줄 {x.row.name}</b><span className="sub" style={{ display: 'block', color: 'var(--red)' }}>{x.errors.join(', ')}</span></span></li>)}</ul><p className="sub">이 줄은 빼고 올립니다. 엑셀에서 고친 뒤 다시 올리면 빠진 사람만 들어갑니다.</p></>}
      {warn.length > 0 && <details><summary>올리지만 확인할 줄 {warn.length}개</summary><ul className="list">{warn.map((x) => <li key={x.line}><span><b>{x.line}번째 줄 {x.row.name}</b><span className="sub" style={{ display: 'block' }}>{x.warnings.join(', ')}</span></span></li>)}</ul></details>}
      {good.length > 0 && <><details><summary>올릴 회원 {good.length}명 보기</summary><ul className="list">{good.map((x) => <li key={x.line}><span><b>{x.row.name}</b> {fmtPhone(x.row.phone)}<span className="sub" style={{ display: 'block' }}>{[x.row.titles, x.row.company].filter(Boolean).join(' · ')}</span></span></li>)}</ul></details>
        <Form key={good.map((x) => x.line).join()} action={commitRoster} submit={`${good.length}명 올리기`}><input type="hidden" name="rows" value={JSON.stringify(good.map((x) => x.row))} /></Form></>}</section>}</>;
}
