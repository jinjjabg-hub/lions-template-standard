'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { putPhoto } from '@/app/actions';
import { matchPhotos, type Target } from '@/lib/photos';
import { shrink } from '@/lib/shrink';
import { MAX_FILE } from '@/lib/text';

type Row = ReturnType<typeof matchPhotos>[number] & { f: File; url: string; state?: 'ok' | 'fail'; error?: string };
const WHY = { '': '', couple: '이름이 둘이라 뺐습니다', none: '명단에 없는 이름입니다', many: '같은 이름이 둘 이상입니다', twice: '같은 회원의 다른 사진이 있어 뺐습니다' };

export function Photos({ people }: { people: Target[] }) {
  const router = useRouter(), [rows, setRows] = useState<Row[]>([]), [over, setOver] = useState(false), [busy, setBusy] = useState(true);
  useEffect(() => setBusy(false), []); // 화면이 준비되기 전에 고른 파일은 놓치므로 그때까지 잠근다
  useEffect(() => () => rows.forEach((r) => URL.revokeObjectURL(r.url)), [rows.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const who = new Map(people.map((p) => [p.id, p])), has = (r: Row) => !!who.get(r.id)?.has;
  const set = (i: number, d: Partial<Row>) => setRows((l) => l.map((r) => (r.index === i ? { ...r, ...d } : r)));
  const ready = rows.filter((r) => r.id && (over || !has(r))), go = ready.filter((r) => r.state !== 'ok'), kept = rows.filter((r) => r.id && has(r) && r.state !== 'ok').length;
  const done = rows.filter((r) => r.state === 'ok').length, failed = rows.filter((r) => r.state === 'fail').length;
  const pick = (files: File[]) => setRows(matchPhotos(files.map((f) => f.name), people).map((m) => ({ ...m, f: files[m.index], url: URL.createObjectURL(files[m.index]) })));
  const send = async () => {
    setBusy(true);
    for (const r of go) {
      const f = await shrink(r.f), fd = new FormData(); fd.set('person_id', r.id); fd.set('photo', f);
      const x = f.size > MAX_FILE ? { error: '사진이 너무 큽니다.' } : await putPhoto(fd).catch(() => ({ error: '인터넷이 끊겼습니다. 다시 눌러 주세요.' }));
      set(r.index, x?.error ? { state: 'fail', error: x.error } : { state: 'ok', error: undefined });
    }
    setBusy(false); router.refresh();
  };
  const taken = new Set(rows.map((r) => r.id)), line = (r: Row) => <li key={r.index}><img className="face" src={r.url} alt="" />
    <span className="grow"><b>{who.get(r.id)?.name ?? r.file}</b><span className="sub" style={{ display: 'block' }}>{r.state === 'ok' ? '올렸습니다' : r.state === 'fail' ? r.error : r.id ? (has(r) ? (over ? '지금 사진을 바꿉니다' : '이미 사진이 있어 그대로 둡니다') : r.file) : WHY[r.why]}</span>
      {(!r.id || r.why) && r.why !== 'couple' && r.why !== 'twice' && r.state !== 'ok' && <select aria-label={`${r.file} 회원 고르기`} value={r.id} disabled={busy} onChange={(e) => set(r.index, { id: e.target.value })}><option value="">올리지 않기</option>{people.filter((p) => p.id === r.id || !taken.has(p.id)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}</span></li>;
  const ask = rows.filter((r) => r.why === 'none' || r.why === 'many'), good = rows.filter((r) => r.id && !r.why), out = rows.filter((r) => r.why === 'couple' || r.why === 'twice');
  return <><section className="card"><h2>사진 고르기</h2><label>사진 파일<input type="file" multiple accept="image/*" disabled={busy} onChange={(e) => pick([...(e.target.files ?? [])])} /></label></section>
    {rows.length > 0 && <section className="card"><h2>확인하고 올리기</h2>
      <p><b>{good.length}명</b>을 찾았습니다.{ask.length > 0 && ` ${ask.length}장은 누구인지 골라 주세요.`}{out.length > 0 && ` ${out.length}장은 뺐습니다.`}</p>
      {ask.length > 0 && <ul className="list">{ask.map(line)}</ul>}
      {(kept > 0 || over) && <label className="check"><input type="checkbox" checked={over} disabled={busy} onChange={(e) => setOver(e.target.checked)} /><span>이미 사진이 있는 회원도 이 사진으로 바꾸기</span></label>}
      {go.length > 0 && <button type="button" className="main full" disabled={busy} onClick={send}>{busy ? `올리는 중 ${done}/${ready.length}` : `${go.length}명 사진 올리기`}</button>}
      <div role="status">{!busy && done > 0 && <p className="msg ok">{done}명의 사진을 올렸습니다.</p>}{!busy && failed > 0 && <p className="msg err">{failed}명은 올리지 못했습니다. 아래에서 까닭을 봐 주세요.</p>}</div>
      {good.length > 0 && <details open><summary>짝을 맞춘 회원 {good.length}명</summary><ul className="list">{good.map(line)}</ul></details>}
      {out.length > 0 && <details><summary>뺀 사진 {out.length}장</summary><ul className="list">{out.map(line)}</ul></details>}</section>}</>;
}
