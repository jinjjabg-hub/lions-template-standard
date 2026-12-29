'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { putPhoto } from '@/app/actions';
import { matchPhotos, type Target } from '@/lib/photos';
import { shrink } from '@/lib/shrink';
import { MAX_FILE } from '@/lib/text';

type Row = ReturnType<typeof matchPhotos>[number] & { f: File; url: string; state?: 'ok' | 'fail'; error?: string };
const WHY = { '': '', none: '명단에 없는 이름입니다', many: '같은 이름이 둘 이상입니다', twice: '같은 회원의 다른 사진이 있어 뺐습니다' };

export function Photos({ people }: { people: Target[] }) {
  const router = useRouter(), [rows, setRows] = useState<Row[]>([]), [over, setOver] = useState(false), [agreed, setAgreed] = useState(false), [busy, setBusy] = useState(true);
  useEffect(() => setBusy(false), []); // 화면이 준비되기 전에 고른 파일은 놓치므로 그때까지 잠근다
  useEffect(() => () => rows.forEach((r) => URL.revokeObjectURL(r.url)), [rows.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const who = new Map(people.map((p) => [p.id, p])), has = (r: Row) => !!who.get(r.id)?.[r.spouse ? 'has_spouse' : 'has'];
  const set = (i: number, d: Partial<Row>) => setRows((l) => l.map((r) => (r.index === i ? { ...r, ...d } : r)));
  const ready = rows.filter((r) => r.id && (agreed || !r.spouse) && (over || !has(r) || r.state === 'ok')), go = ready.filter((r) => r.state !== 'ok'), kept = rows.some((r) => r.id && has(r) && r.state !== 'ok');
  const done = rows.filter((r) => r.state === 'ok').length, failed = rows.filter((r) => r.state === 'fail').length;
  const pick = (files: File[]) => { setAgreed(false); setRows(matchPhotos(files.map((f) => f.name), people).map((m) => ({ ...m, f: files[m.index], url: URL.createObjectURL(files[m.index]) }))); };
  const send = async () => {
    setBusy(true);
    for (const r of go) {
      const f = await shrink(r.f), fd = new FormData(); fd.set('person_id', r.id); fd.set('photo', f); fd.set('spouse', r.spouse); if (agreed) fd.set('consented', 'on');
      const x = f.size > MAX_FILE ? { error: '사진이 너무 큽니다.' } : await putPhoto(fd).catch(() => ({ error: '인터넷이 끊겼습니다. 다시 눌러 주세요.' }));
      set(r.index, x?.error ? { state: 'fail', error: x.error } : { state: 'ok', error: undefined });
    }
    setBusy(false); router.refresh();
  };
  const note = (r: Row) => r.state === 'ok' ? '올렸습니다' : r.state === 'fail' ? r.error : !r.id ? WHY[r.why] : r.spouse && !agreed ? '동의를 확인하면 올립니다' : !has(r) ? r.file : over ? '지금 사진을 바꿉니다' : '이미 사진이 있어 그대로 둡니다';
  const ask = rows.filter((r) => r.why === 'none' || r.why === 'many'), one = rows.filter((r) => r.id && !r.why && !r.spouse), two = rows.filter((r) => r.id && !r.why && r.spouse), out = rows.filter((r) => r.why === 'twice');
  const taken = new Set(rows.filter((r) => r.id).map((r) => r.id + !!r.spouse)), line = (r: Row) => <li key={r.index}><img className="face" src={r.url} alt="" />
    <span className="grow"><b>{who.get(r.id)?.name ?? r.file}{r.id && r.spouse && `, ${r.spouse}`}</b><span className="sub" style={{ display: 'block' }}>{note(r)}</span>
      {ask.includes(r) && r.state !== 'ok' && <select aria-label={`${r.file} 회원 고르기`} value={r.id} disabled={busy} onChange={(e) => set(r.index, { id: e.target.value })}><option value="">올리지 않기</option>{people.filter((p) => p.id === r.id || !taken.has(p.id + !!r.spouse)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}</span></li>;
  const list = (t: string, l: Row[], open = false) => l.length > 0 && <details open={open}><summary>{t}</summary><ul className="list">{l.map(line)}</ul></details>;
  return <><section className="card"><h2>사진 고르기</h2><label>사진 파일<input type="file" multiple accept="image/*" disabled={busy} onChange={(e) => pick([...(e.target.files ?? [])])} /></label></section>
    {rows.length > 0 && <section className="card"><h2>확인하고 올리기</h2>
      <p>회원 사진 <b>{one.length}장</b>{two.length > 0 && <>, 배우자 사진 <b>{two.length}장</b></>}을 찾았습니다.{ask.length > 0 && ` ${ask.length}장은 누구인지 골라 주세요.`}{out.length > 0 && ` ${out.length}장은 뺐습니다.`}</p>
      {ask.length > 0 && <ul className="list">{ask.map(line)}</ul>}
      {rows.some((r) => r.id && r.spouse) && <label className="check"><input type="checkbox" checked={agreed} disabled={busy} onChange={(e) => setAgreed(e.target.checked)} /><span>배우자 본인들에게 이름과 배우자 사진을 우리 클럽 회원에게 보여도 된다는 동의를 받았습니다</span></label>}
      {(kept || over) && <label className="check"><input type="checkbox" checked={over} disabled={busy} onChange={(e) => setOver(e.target.checked)} /><span>이미 사진이 있는 회원도 이 사진으로 바꾸기</span></label>}
      {go.length > 0 && <button type="button" className="main full" disabled={busy} onClick={send}>{busy ? `올리는 중 ${done}/${ready.length}` : `사진 ${go.length}장 올리기`}</button>}
      <div role="status">{!busy && done > 0 && <p className="msg ok">사진 {done}장을 올렸습니다.</p>}{!busy && failed > 0 && <p className="msg err">{failed}장은 올리지 못했습니다. 아래에서 까닭을 봐 주세요.</p>}</div>
      {list(`회원 사진 ${one.length}장`, one, true)}{list(`배우자 사진 ${two.length}장`, two, true)}{list(`뺀 사진 ${out.length}장`, out)}</section>}</>;
}
