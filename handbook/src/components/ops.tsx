'use client';
import { useActionState, useEffect, useState, useTransition } from 'react';
import { answerEvent, attend, logout, removePush, savePush } from '@/app/actions';
import { Msg, Submit } from './client';

/** 참석·불참 버튼. 이미 고른 쪽이 노랗게 보이고, 마감 전에는 언제든 바꿀 수 있다. */
export function Answer({ id, answer }: { id: string; answer: string | null }) {
  const [r, run, busy] = useActionState(answerEvent, null);
  return <form action={run}><input type="hidden" name="id" value={id} /><div className="row">
    {[['yes', '참석'], ['no', '불참']].map(([k, t]) => <button key={k} name="answer" value={k} disabled={busy} aria-pressed={answer === k} className={(answer === k ? 'main' : 'line') + ' grow'}>{answer === k ? `✓ ${t}` : t}</button>)}
  </div><Msg r={r} /></form>;
}

type P = { person_id: string; name: string; title: string | null; answer: string | null; attended: boolean };
/** 출석 체크. 누르면 바로 저장되고, 저장이 안 되면 원래대로 돌아간다. */
export function Attendance({ id, people }: { id: string; people: P[] }) {
  const [on, setOn] = useState(() => new Set(people.filter((p) => p.attended).map((p) => p.person_id)));
  const [err, setErr] = useState(''), [wait, start] = useTransition();
  const yes = people.filter((p) => p.answer === 'yes' && !on.has(p.person_id)).map((p) => p.person_id);
  const flip = (ids: string[], v: boolean) => {
    const put = (x: boolean) => setOn((s) => { const n = new Set(s); ids.forEach((i) => (x ? n.add(i) : n.delete(i))); return n; });
    put(v); setErr('');
    start(async () => { const r = await attend(id, ids, v).catch(() => ({ error: '저장하지 못했습니다. 인터넷 연결을 확인해 주세요.' })); if (r?.error) { put(!v); setErr(r.error); } });
  };
  return <><p role="status"><b>출석 {on.size}명</b>{wait && <span className="sub"> 저장하는 중…</span>}</p>
    {err && <p className="msg err">{err}</p>}
    {yes.length > 0 && <button type="button" className="line full" onClick={() => flip(yes, true)}>참석이라고 답한 {yes.length}명 모두 출석</button>}
    <ul className="list">{people.map((p) => { const x = on.has(p.person_id); return <li key={p.person_id}><span className="grow"><b>{p.name}</b><span className="sub" style={{ display: 'block' }}>{p.answer === 'yes' ? '참석 답변' : p.answer === 'no' ? '불참 답변' : '답변 없음'}</span></span>
      <button type="button" className={(x ? 'main' : 'line') + ' small'} aria-pressed={x} aria-label={`${p.name} 출석`} onClick={() => flip([p.person_id], !x)}>{x ? '✓ 출석' : '출석'}</button></li>; })}</ul></>;
}

/** 총무 휴대폰의 문자 앱을 연다. 앱이 문자를 보내지는 않는다. 한 번에 20명씩 나눈다. */
export function SmsGroup({ phones, text, path }: { phones: string[]; text: string; path: string }) {
  const [env, setEnv] = useState({ ios: false, origin: '' });
  useEffect(() => setEnv({ ios: /iPhone|iPad|iPod/.test(navigator.userAgent), origin: location.origin }), []);
  const body = encodeURIComponent(`${text}\n${env.origin}${path}`), groups = Array.from({ length: Math.ceil(phones.length / 20) }, (_, i) => phones.slice(i * 20, i * 20 + 20));
  return <><div className="row">{groups.map((g, i) => <a key={i} className="btn line grow" href={env.ios ? `sms:/open?addresses=${g.join(',')}&body=${body}` : `sms:${g.join(',')}?body=${body}`}>
    {groups.length > 1 ? `문자 쓰기 (${i * 20 + 1}~${i * 20 + g.length}번째)` : `${g.length}명에게 문자 쓰기`}</a>)}</div>
    <p className="sub">내 휴대폰의 문자 앱이 열립니다. 보내기는 직접 누르시고, 문자 요금은 내 요금제를 따릅니다.</p></>;
}

const bytes = (k: string) => Uint8Array.from(atob(k.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
export function PushSwitch({ vapid }: { vapid: string }) {
  const [st, setSt] = useState<'wait' | 'none' | 'ios' | 'denied' | 'on' | 'off'>('wait'), [r, setR] = useState<{ ok?: string; error?: string } | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => { (async () => {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent), app = matchMedia('(display-mode: standalone)').matches;
    if (ios && !app) return setSt('ios');
    if (!vapid || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return setSt('none');
    if (Notification.permission === 'denied') return setSt('denied');
    setSt(await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() ? 'on' : 'off');
  })().catch(() => setSt('none')); }, [vapid]);
  const flip = async () => {
    setBusy(true); setR(null);
    try {
      if (st === 'on') { setR(await stopPush()); setSt('off'); }
      else {
        if (await Notification.requestPermission() !== 'granted') { setSt(Notification.permission === 'denied' ? 'denied' : 'off'); return; }
        const sub = await (await navigator.serviceWorker.ready).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(vapid) }), j = sub.toJSON();
        const x = await savePush({ endpoint: sub.endpoint, key: j.keys!.p256dh, auth: j.keys!.auth });
        if (x?.error) await sub.unsubscribe(); else setSt('on');
        setR(x);
      }
    } catch { setR({ error: '알림을 바꾸지 못했습니다. 잠시 뒤에 다시 해 주세요.' }); } finally { setBusy(false); }
  };
  return <section className="card"><h2>앱 알림</h2>
    {st === 'ios' ? <p>아이폰은 이 앱을 홈 화면에 추가한 뒤에 알림을 켤 수 있습니다. 사파리 아래쪽 공유 버튼을 누르고 "홈 화면에 추가"를 고른 다음, 홈 화면에서 앱을 열어 주세요.</p>
      : st === 'none' ? <p>이 휴대폰이나 브라우저에서는 알림을 쓸 수 없습니다.</p>
      : st === 'denied' ? <p>알림이 막혀 있습니다. 휴대폰 설정에서 이 앱의 알림을 허용한 뒤 다시 열어 주세요.</p>
      : <><p>{st === 'on' ? '이 휴대폰에서 알림을 받고 있습니다.' : '새 행사와 소식을 휴대폰 알림으로 받습니다.'}</p><button type="button" className={(st === 'on' ? 'line' : 'main') + ' full'} disabled={busy || st === 'wait'} onClick={flip}>{busy ? '잠시만요…' : st === 'on' ? '알림 끄기' : '알림 켜기'}</button></>}
    <Msg r={r} /></section>;
}
async function stopPush() {
  const sub = await (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription();
  if (!sub) return null;
  const r = await removePush(sub.endpoint); await sub.unsubscribe(); return r;
}
/** 나갈 때 이 휴대폰의 알림도 끈다. 다음 사람에게 내 알림이 가지 않게 한다. */
export const Logout = () => <form className="grow" action={async () => { await stopPush().catch(() => {}); await logout(); }}><Submit className="line full">나가기</Submit></form>;

/** 회비 청구할 회원 고르기. 회원 구분마다 한꺼번에 넣고 뺄 수 있다. */
export function PickMembers({ people }: { people: { person_id: string; name: string; member_type: string; status: string }[] }) {
  const [on, setOn] = useState(() => new Set(people.filter((p) => p.status === 'active').map((p) => p.person_id)));
  const set = (ids: string[], v: boolean) => setOn((s) => { const n = new Set(s); ids.forEach((i) => (v ? n.add(i) : n.delete(i))); return n; });
  return <fieldset><legend>낼 회원 <b>{on.size}명</b></legend>
    <div className="chips">{[...new Set(people.map((p) => p.member_type))].map((t) => { const ids = people.filter((p) => p.member_type === t).map((p) => p.person_id), all = ids.every((i) => on.has(i));
      return <button key={t} type="button" className={(all ? '' : 'line') + ' small'} aria-pressed={all} onClick={() => set(ids, !all)}>{t} {ids.length}</button>; })}</div>
    <div className="pick">{people.map((p) => <label className="check" key={p.person_id}><input type="checkbox" name="person_id" value={p.person_id} checked={on.has(p.person_id)} onChange={(e) => set([p.person_id], e.target.checked)} /><span>{p.name}{p.status === 'leave' && <span className="sub"> 휴회</span>}</span></label>)}</div></fieldset>;
}
