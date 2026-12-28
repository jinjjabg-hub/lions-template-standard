// 연습용 클럽. 모두 지어낸 사람이고 010-0000-10xx 는 실제로 쓰지 않는 번호다.
import { config } from 'dotenv';
import pg from 'pg';
config({ path: '.env.local', quiet: true });
if (!/127\.0\.0\.1|localhost/.test(process.env.DB_URL ?? '')) throw new Error('개발용 DB에서만 쓴다');
const db = new pg.Client({ connectionString: process.env.DB_URL });
const one = async (q: string, v: unknown[] = []) => Object.values((await db.query(q, v)).rows[0])[0] as string;

const NAMES = ['한바다', '윤슬찬', '도하늘', '마루한', '서리안', '길가온', '봄나래', '여름한', '구름재', '모란희', '초롱연', '해솔민', '단비온', '아라찬', '버들민', '새길호', '가람솔', '누리봄', '다온결', '라온휘', '미르찬', '벼리온', '소담재', '아름드', '이든솔', '재빛나', '찬솔길', '큰솔민', '터울한', '푸른별', '하람온', '별하늘', '한결솔', '온새미', '꽃잎새', '달빛온'];
const JOBS = [['건축사무소', '건축'], ['식품', '식품'], ['인쇄', '인쇄·광고'], ['세무회계', '세무·법률'], ['치과의원', '의료'], ['해운물류', '물류'], ['정밀', '제조'], ['정밀기계', '제조'], ['인테리어', '건축']];
const TITLES: [number, string, string?][] = [[0, '회장'], [1, '직전회장'], [2, '제1부회장'], [3, '총무'], [4, '재무'], [5, '라이온테마'], [6, '테일튀스터'], [7, '감사'], [8, '이사'], [9, '이사'], [10, '이사'], [11, '이사'], [12, '위원장', '국제친선'], [13, '위원', '국제친선'], [14, '위원장', '사업봉사'], [15, '위원', '사업봉사'], [16, '위원', '사업봉사']];

(async () => {
  await db.connect();
  await db.query(`delete from auth.users where phone like '821000001%'`);
  await db.query(`delete from public.clubs where name = '한빛라이온스클럽'`);
  await db.query(`delete from public.people p where not exists (select 1 from public.memberships m where m.person_id = p.id)`);
  const token = await one(`select app.create_club('한빛라이온스클럽', $1, '01000001001')`, [NAMES[0]]);
  const club = await one(`select id from public.clubs where name = '한빛라이온스클럽'`), term = await one('select app.current_term()');
  await db.query(`insert into public.terms(starts_on) values ('2025-07-01') on conflict do nothing`);
  const last = await one(`select id from public.terms where starts_on = '2025-07-01'`);
  await db.query(`update public.clubs set club_no='000000', founded_on='1990-09-24', meeting_note='이사회 매월 3일, 월례회 매월 18일', office_address='부산시 ○○구 ○○로 1, 4층', office_phone='051-000-0000', dues_account='연습은행 000-0000-0000' where id=$1`, [club]);
  await db.query(`insert into public.club_terms values ($1,$2,37,'웃으며 봉사하고 함께 성장하는 라이온'),($1,$3,36,null) on conflict do nothing`, [club, term, last]);
  const ids: string[] = [];
  for (const [i, name] of NAMES.entries()) {
    const phone = `010000010${String(i + 1).padStart(2, '0')}`, [co, ind] = JOBS[i % JOBS.length];
    const id = i === 0 ? await one('select id from public.people where phone=$1', [phone]) : await one('insert into public.people(name,phone) values ($1,$2) returning id', [name, phone]);
    ids.push(id);
    await db.query(`update public.people set company=$2, industry=$3, birth_date=$4, birth_lunar=$5, home_address='부산시 ○○구 연습용 주소', work_address='부산시 ○○구 ○○로 ' || $6, email=$7 where id=$1`,
      [id, `${name.slice(1)} ${co}`, ind, `${1950 + i}-0${1 + (i % 9)}-1${i % 9}`, i % 3 === 0, String(i + 1), `member${i + 1}@example.com`]);
    if (i) await db.query('insert into public.memberships(person_id,club_id) values ($1,$2)', [id, club]);
    await db.query(`update public.memberships set joined_on=$2, member_type=$3, sponsor_name=$4 where person_id=$1`, [id, `${1995 + (i % 28)}-03-01`, i < 8 ? '평생회원' : '정회원', NAMES[(i + 5) % 36]]);
    if (i && i < 28) { // 28명은 가입한 상태, 나머지는 가입 전
      const u = await one(`insert into auth.users(instance_id,id,aud,role,phone,phone_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,recovery_token,email_change,email_change_token_new) values ('00000000-0000-0000-0000-000000000000',gen_random_uuid(),'authenticated','authenticated',$1,now(),'{"provider":"phone","providers":["phone"]}','{}',now(),now(),'','','','') returning id`, ['82' + phone.slice(1)]);
      await db.query(`insert into auth.identities(id,user_id,provider_id,provider,identity_data,created_at,updated_at) values (gen_random_uuid(),$1::uuid,$1::text,'phone',jsonb_build_object('sub',$1::text,'phone',$2::text),now(),now())`, [u, '82' + phone.slice(1)]);
      await db.query('insert into public.accounts(user_id,person_id) values ($1,$2)', [u, id]);
    }
  }
  for (const [t, shift] of [[term, 0], [last, 9]] as const) for (const [i, title, com] of TITLES) {
    const k = (i + shift) % 36;
    await db.query('insert into public.positions(term_id,person_id,person_name,club_id,grp,title,committee,sort) values ($1,$2,$3,$4,app.title_grp($5),$5,$6,app.title_sort($5))', [t, ids[k], NAMES[k], club, title, com ?? null]);
  }
  await db.query(`insert into public.club_roles(club_id,person_id,role) values ($1,$2,'secretary'),($1,$3,'treasurer')`, [club, ids[3], ids[4]]);
  await db.query(`insert into public.privacy_settings values ($1,'phone','private')`, [ids[9]]);
  await db.query(`insert into public.club_documents(club_id,category,title,body,sort) values ($1,'라이온스','윤리강령 (연습용 글)','이곳에 수첩의 윤리강령이 들어갑니다.',1),($1,'규정','헌장 및 부칙 (연습용 글)','이곳에 수첩의 헌장이 들어갑니다.',10)`, [club]);
  // 행사, 소식, 회비. 날짜는 오늘을 기준으로 잡아 언제 넣어도 다가오는 행사가 있다.
  const ev = (title: string, days: number, hour: number, place: string, body: string) => one(`insert into public.events(club_id,title,starts_at,place,body) values ($1,$2,((app.today() + $3::int) + make_time($4,30,0)) at time zone 'Asia/Seoul',$5,$6) returning id`, [club, title, days, hour, place, body]);
  const say = (e: string, from: number, to: number, answer: string | null, attended: boolean | null) => db.query('insert into public.event_responses(event_id,club_id,person_id,answer,attended) select $1,$2,x,$4,$5 from unnest($3::uuid[]) x', [e, club, ids.slice(from, to), answer, attended]);
  const next = await ev('신년 월례회', 12, 18, '연습호텔 3층', '저녁 식사가 있습니다.\n주차는 지하 2층을 써 주세요.'); await ev('어르신 도시락 봉사', 26, 9, '연습복지관', '조끼를 입고 오세요.');
  await say(next, 10, 20, 'yes', null); await say(next, 20, 23, 'no', null);
  const p1 = await ev('송년 월례회', -10, 18, '연습호텔 3층', ''), p2 = await ev('김장 나눔 봉사', -30, 9, '연습복지관', '');
  await say(p1, 1, 22, 'yes', true); await say(p1, 22, 26, 'no', null); await say(p2, 5, 18, 'yes', true); await say(p2, 18, 20, 'yes', null);
  for (const [k, t, b, who, d] of [['service', '김장 300포기를 전했습니다', '연습복지관에 김장을 전했습니다. 함께해 주셔서 고맙습니다.', null, 28], ['notice', '연회비 안내', '이번 회기 연회비를 받고 있습니다. 내 정보에서 확인해 주세요.', null, 9], ['family', `${NAMES[12]}님 자녀 결혼`, '1월 넷째 토요일 낮 12시, 연습예식장 2층', ids[12], 2]])
    await db.query(`insert into public.notices(club_id,kind,title,body,about_person,created_at) values ($1,$2,$3,$4,$5,now() - make_interval(days => $6))`, [club, k, t, b, who, d]);
  await db.query(`insert into public.dues_charges(club_id,person_id,person_name,term_id,title,amount,due_on) select $1,p.id,p.name,$2,'연회비',300000,(select starts_on + 122 from public.terms where id=$2) from public.people p where p.id = any($3)`, [club, term, ids]);
  await db.query(`insert into public.dues_payments(charge_id,amount,paid_on) select id,300000,app.today() - 20 from public.dues_charges where club_id=$1 and person_id = any($2)`, [club, ids.slice(0, 20)]);
  await db.query(`insert into public.dues_payments(charge_id,amount,paid_on,memo) select id,150000,app.today() - 5,'절반 먼저' from public.dues_charges where club_id=$1 and person_id = any($2)`, [club, ids.slice(20, 23)]);
  console.log(JSON.stringify({ token }));
  await db.end();
})().catch((e) => { console.error(e); process.exit(1); });
