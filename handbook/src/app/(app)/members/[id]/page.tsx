import Link from 'next/link';
import { notFound } from 'next/navigation';
import { call, db, myClub } from '@/lib/supabase';
import { Face, Info } from '@/components/ui';
import { Form } from '@/components/client';
import { saveNote } from '@/app/actions';
import { fmtPhone, fmtTime } from '@/lib/text';
export default async function Card({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, { admin } = await myClub();
  const c = /^[0-9a-f-]{36}$/.test(id) ? await call('member_card', { p_person: id }) : null;
  if (!c) notFound();
  const self = c.rel === 'self', phone = c.phone ?? c.admin_phone;
  const note = self ? null : (await (await db()).from('private_notes').select('body').eq('person_id', id).maybeSingle()).data;
  const tel = (p?: string) => p && <a href={`tel:${p.split(/[,/~]/)[0].replace(/[^\d+]/g, '')}`}>{p}</a>;
  return <>
    <div className="card"><div className="row" style={{ gap: 18 }}><Face id={id} name={c.name} has={c.has_photo} big />
      <div className="grow"><h1>{c.name} {c.name_hanja && <span className="sub">{c.name_hanja}</span>}</h1>{c.title && <p><b>{c.title}</b></p>}<p className="sub">{c.club_name}</p>
        {c.joined_year && <p className="sub">{c.joined_year}년 입회 · {c.member_type}</p>}</div></div>
      {!self && phone && <div className="row"><a className="btn main grow" href={`tel:${phone}`}>전화하기</a><a className="btn line grow" href={`sms:${phone}`}>문자 보내기</a></div>}
      {phone && <p>{fmtPhone(phone)} {c.admin_phone && <span className="tag">회장·총무에게만 보임</span>}</p>}
      {!c.joined && <p className="sub">아직 앱에 가입하지 않아 이름과 직책{c.phone && ', 번호'}만 보입니다.</p>}
      {self && <Link className="btn line full" href="/me">내 정보 고치기</Link>}
      {admin && c.rel === 'club' && <Link className="btn line full" href={`/admin/members/${id}`}>명단 고치기</Link>}</div>
    {(c.company || c.industry || c.work_address || c.work_phone) && <section className="card"><h2>사업장</h2><Info rows={[['상호', c.company], ['업종', c.industry], ['주소', c.work_address], ['전화', tel(c.work_phone)], ['팩스', c.work_fax]]} /></section>}
    {(c.email || c.birthday || c.home_address || c.home_phone || c.sponsor_name || c.name_en) && <section className="card"><h2>더 알아보기</h2><Info rows={[
      ['영문 이름', c.name_en], ['이메일', c.email && <a href={`mailto:${c.email}`}>{c.email}</a>], ['생일', c.birthday && `${+c.birthday.slice(0, 2)}월 ${+c.birthday.slice(3)}일${c.birth_lunar ? ' (음력)' : ''}`],
      ['집 주소', c.home_address], ['집 전화', tel(c.home_phone)], ['스폰서', c.sponsor_name]]} /></section>}
    {c.spouse_name && <section className="card"><h2>배우자</h2><div className="row">{c.has_spouse_photo && <img className="face mid" src={`/api/photo/${id}?spouse`} alt={`${c.spouse_name}님 사진`} loading="lazy" />}<div className="grow"><p><b>{c.spouse_name}</b></p>{c.spouse_phone && <p>{tel(fmtPhone(c.spouse_phone))}</p>}</div></div></section>}
    {c.positions.length > 0 && <section className="card"><h2>맡은 직책</h2><ul className="list">{c.positions.map((p: any, i: number) => <li key={i}><span className="grow">{p.title}{p.club !== c.club_name && <span className="sub"> · {p.club}</span>}</span><span className="sub">{p.term}</span></li>)}</ul></section>}
    {c.together.length > 0 && <section className="card"><h2>함께한 자리</h2><ul className="list">{c.together.map((e: any, i: number) => <li key={i}><span className="grow">{e.title}</span><span className="sub">{fmtTime(e.at)}</span></li>)}</ul></section>}
    {!self && <section className="card"><h2>나만 보는 메모</h2><Form action={saveNote} submit="메모 저장" className="line full"><input type="hidden" name="person_id" value={id} /><textarea name="body" aria-label="나만 보는 메모" maxLength={2000} defaultValue={note?.body ?? ''} placeholder="다른 사람에게는 보이지 않습니다" /></Form></section>}
  </>;
}
