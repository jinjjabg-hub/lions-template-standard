-- 연습용 클럽. 모두 지어낸 사람이고 010-0000-10xx 는 실제로 쓰지 않는 번호다.
-- 날짜는 넣는 날을 기준으로 잡아, 언제 넣어도 다가오는 행사와 지난 행사가 있다.
do $demo$
declare
  names text[] := array['한바다','윤슬찬','도하늘','마루한','서리안','길가온','봄나래','여름한','구름재','모란희','초롱연','해솔민','단비온','아라찬','버들민','새길호','가람솔','누리봄','다온결','라온휘','미르찬','벼리온','소담재','아름드','이든솔','재빛나','찬솔길','큰솔민','터울한','푸른별','하람온','별하늘','한결솔','온새미','꽃잎새','달빛온'];
  jobs text[] := array['건축사무소','식품','인쇄','세무회계','치과의원','해운물류','정밀','정밀기계','인테리어'];
  fields text[] := array['건축','식품','인쇄·광고','세무·법률','의료','물류','제조','제조','건축'];
  titles text[] := array['회장','직전회장','제1부회장','총무','재무','라이온테마','테일튀스터','감사','이사','이사','이사','이사','위원장','위원','위원장','위원','위원'];
  coms text[] := array[null,null,null,null,null,null,null,null,null,null,null,null,'국제친선','국제친선','사업봉사','사업봉사','사업봉사'];
  -- 참이면 회장도 이미 가입한 상태로 넣는다 (초대 링크 없이 바로 로그인)
  all_in boolean := coalesce(current_setting('demo.all_joined', true), '') = 'on';
  token text; c uuid; now_t uuid; last_t uuid; ids uuid[] := '{}'; p uuid; u uuid; ph text; j int; k int; x record; e uuid;
begin
  token := app.create_club('한빛라이온스클럽', names[1], '01000001001');
  perform set_config('demo.token', token, false);
  select id into c from public.clubs where name = '한빛라이온스클럽';
  now_t := app.current_term();
  insert into public.terms(starts_on) values ((select (starts_on - interval '1 year')::date from public.terms where id = now_t)) on conflict do nothing;
  select id into last_t from public.terms where starts_on = (select (starts_on - interval '1 year')::date from public.terms where id = now_t);
  update public.clubs set club_no = '000000', founded_on = '1990-09-24', meeting_note = '이사회 매월 3일, 월례회 매월 18일', office_address = '부산시 ○○구 ○○로 1, 4층', office_phone = '051-000-0000', dues_account = '연습은행 000-0000-0000' where id = c;
  insert into public.club_terms values (c, now_t, 37, '웃으며 봉사하고 함께 성장하는 라이온'), (c, last_t, 36, null) on conflict do nothing;

  for i in 0..35 loop
    ph := '010000010' || lpad((i + 1)::text, 2, '0'); j := i % 9 + 1;
    if i = 0 then select id into p from public.people where phone = ph;
    else insert into public.people(name, phone) values (names[i + 1], ph) returning id into p; insert into public.memberships(person_id, club_id) values (p, c); end if;
    ids := ids || p;
    update public.people set company = substr(names[i + 1], 2) || ' ' || jobs[j], industry = fields[j], birth_date = make_date(1950 + i, j, 10 + i % 9), birth_lunar = i % 3 = 0,
      home_address = '부산시 ○○구 연습용 주소', work_address = '부산시 ○○구 ○○로 ' || (i + 1), email = 'member' || (i + 1) || '@example.com' where id = p;
    update public.memberships set joined_on = make_date(1995 + i % 28, 3, 1), member_type = case when i < 8 then '평생회원' else '정회원' end, sponsor_name = names[(i + 5) % 36 + 1] where person_id = p;
    if i < 28 and (i > 0 or all_in) then -- 28명은 가입한 상태, 나머지는 가입 전
      insert into auth.users(instance_id, id, aud, role, phone, phone_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
      values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', '82' || substr(ph, 2), now(), '{"provider":"phone","providers":["phone"]}', '{}', now(), now(), '', '', '', '') returning id into u;
      insert into auth.identities(id, user_id, provider_id, provider, identity_data, created_at, updated_at) values (gen_random_uuid(), u, u::text, 'phone', jsonb_build_object('sub', u::text, 'phone', '82' || substr(ph, 2)), now(), now());
      insert into public.accounts(user_id, person_id) values (u, p);
    end if;
  end loop;

  for x in select * from (values (now_t, 0), (last_t, 9)) v(term, shift) loop
    for i in 1..17 loop
      k := (i - 1 + x.shift) % 36 + 1;
      insert into public.positions(term_id, person_id, person_name, club_id, grp, title, committee, sort) values (x.term, ids[k], names[k], c, app.title_grp(titles[i]), titles[i], coms[i], app.title_sort(titles[i]));
    end loop;
  end loop;
  insert into public.club_roles(club_id, person_id, role) values (c, ids[4], 'secretary'), (c, ids[5], 'treasurer');
  insert into public.privacy_settings values (ids[10], 'phone', 'private');
  insert into public.club_documents(club_id, category, title, body, sort) values (c, '라이온스', '윤리강령 (연습용 글)', '이곳에 수첩의 윤리강령이 들어갑니다.', 1), (c, '규정', '헌장 및 부칙 (연습용 글)', '이곳에 수첩의 헌장이 들어갑니다.', 10);

  -- 행사와 답변. yes, no 는 회원 순서의 범위
  for x in select * from (values
    ('신년 월례회', 12, 18, '연습호텔 3층', E'저녁 식사가 있습니다.\n주차는 지하 2층을 써 주세요.', '[11,21)'::int4range, '[21,24)'::int4range, null::boolean),
    ('어르신 도시락 봉사', 26, 9, '연습복지관', '조끼를 입고 오세요.', 'empty', 'empty', null),
    ('송년 월례회', -10, 18, '연습호텔 3층', '', '[2,23)', '[23,27)', true),
    ('김장 나눔 봉사', -30, 9, '연습복지관', '', '[6,21)', 'empty', true)) v(title, days, hr, place, body, yes, no, came) loop
    insert into public.events(club_id, title, starts_at, place, body) values (c, x.title, ((app.today() + x.days) + make_time(x.hr, 30, 0)) at time zone 'Asia/Seoul', x.place, x.body) returning id into e;
    insert into public.event_responses(event_id, club_id, person_id, answer, attended)
      select e, c, ids[n], case when x.yes @> n then 'yes' else 'no' end, case when x.yes @> n and not (x.title = '김장 나눔 봉사' and n > 18) then x.came end from generate_series(1, 36) n where x.yes @> n or x.no @> n;
  end loop;

  insert into public.notices(club_id, kind, title, body, about_person, created_at) values
    (c, 'service', '김장 300포기를 전했습니다', '연습복지관에 김장을 전했습니다. 함께해 주셔서 고맙습니다.', null, now() - interval '28 days'),
    (c, 'notice', '연회비 안내', '이번 회기 연회비를 받고 있습니다. 내 정보에서 확인해 주세요.', null, now() - interval '9 days'),
    (c, 'family', names[13] || '님 자녀 결혼', '1월 넷째 토요일 낮 12시, 연습예식장 2층', ids[13], now() - interval '2 days');

  insert into public.dues_charges(club_id, person_id, person_name, term_id, title, amount, due_on) select c, q.id, q.name, now_t, '연회비', 300000, (select starts_on + 122 from public.terms where id = now_t) from public.people q where q.id = any(ids);
  insert into public.dues_payments(charge_id, amount, paid_on) select id, 300000, app.today() - 20 from public.dues_charges where club_id = c and person_id = any(ids[1:20]);
  insert into public.dues_payments(charge_id, amount, paid_on, memo) select id, 150000, app.today() - 5, '절반 먼저' from public.dues_charges where club_id = c and person_id = any(ids[21:23]);
end $demo$;
