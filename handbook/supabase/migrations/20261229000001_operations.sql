-- 2단계: 행사와 출석, 소식, 앱 알림, 회비, 회기 교체

alter table public.events add column answer_until date, add column canceled_at timestamptz, add column reminded_at timestamptz;
alter table public.events add check (length(title) between 1 and 100), add check (length(body) <= 5000), add check (length(place) <= 200);
create index on public.events (club_id, starts_at);
create index on public.event_responses (person_id);
alter table public.notices add column about_person uuid references public.people on delete set null;
alter table public.notices add check (length(title) between 1 and 100), add check (length(body) <= 5000);
create index on public.notices (club_id, created_at desc);
create index on public.dues_payments (charge_id);
-- 같은 회비를 같은 사람에게 두 번 청구하지 않는다
create unique index dues_once on public.dues_charges (club_id, term_id, person_id, title);
alter table public.dues_charges add check (amount <= 100000000);

-- 앱 알림을 켠 휴대폰. 로그인을 끊으면 함께 지워진다.
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.accounts (person_id) on update cascade on delete cascade,
  endpoint text not null unique, p256dh text not null, auth text not null, created_at timestamptz not null default now()
);
create index on public.push_subscriptions (person_id);
create table app.push_outbox (
  id bigint generated always as identity primary key, batch uuid not null,
  sub_id uuid not null references public.push_subscriptions on delete cascade,
  title text not null, body text not null, url text not null, at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
alter table app.push_outbox enable row level security;
revoke all on public.push_subscriptions, app.push_outbox from public, anon, authenticated;

-- app.txt()는 300자에서 자르므로 긴 글은 따로 받는다. 5,000자를 넘으면 자르지 않고 알려 준다.
create function app.long_txt(p jsonb, k text) returns text language plpgsql immutable set search_path = '' as $$
begin
  if length(btrim(p ->> k)) > 5000 then raise exception '글은 5,000자까지 쓸 수 있습니다.'; end if;
  return nullif(btrim(p ->> k), '');
end $$;

-- 행사 ------------------------------------------------------------------
-- 내가 어느 클럽 회원으로 이 행사를 보는가. 볼 수 없으면 비어 있다.
create function app.event_club(p_event uuid) returns uuid language sql stable security definer set search_path = '' as $$
  select x.club from (
    select e.club_id as club, 0 as o from public.events e where e.id = p_event and app.in_club(e.club_id)
    union all
    select c.club_id, 1 from public.event_clubs c join public.events e on e.id = c.event_id
    where c.event_id = p_event and app.in_club(c.club_id) and app.linked(c.club_id, e.club_id)) x order by o limit 1
$$;
-- 우리 클럽 사람만 센다. 퇴회한 사람은 다가오는 행사에서만 빼고, 지난 행사의 숫자는 그대로 둔다.
create function app.event_counts(p_event uuid, p_club uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  with e as (select starts_at < now() as past from public.events where id = p_event),
  r as (select r.answer, r.attended from public.event_responses r, e where r.event_id = p_event and r.club_id = p_club
    and (e.past or exists (select 1 from public.memberships m where m.club_id = p_club and m.person_id = r.person_id and m.status <> 'withdrawn')))
  select jsonb_build_object('yes', count(*) filter (where answer = 'yes'), 'no', count(*) filter (where answer = 'no'), 'attended', count(*) filter (where attended),
    'none', (select count(*) from public.memberships m where m.club_id = p_club and m.status = 'active'
      and not exists (select 1 from public.event_responses x where x.event_id = p_event and x.person_id = m.person_id and x.answer is not null))) from r
$$;

create function public.list_events(p_club uuid, p_past boolean default false, p_limit int default 30) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'title', e.title, 'starts_at', e.starts_at, 'place', e.place, 'answer_until', e.answer_until,
      'canceled', e.canceled_at is not null, 'answer', r.answer, 'attended', r.attended, 'counts', app.event_counts(e.id, p_club)) order by e.o), '[]')
  from (select v.*, row_number() over (order by case when p_past then -extract(epoch from v.starts_at) else extract(epoch from v.starts_at) end) as o
    from public.events v where app.in_club(p_club) and app.event_club(v.id) = p_club
      and (v.club_id = p_club or exists (select 1 from public.event_clubs c where c.event_id = v.id and c.club_id = p_club))
      and case when p_past then v.starts_at < now() - interval '6 hours' else v.starts_at >= now() - interval '6 hours' end
    order by o limit least(greatest(p_limit, 1), 100)) e
  left join public.event_responses r on r.event_id = e.id and r.person_id = app.me()
$$;

create function public.event_detail(p_event uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c uuid := app.event_club(p_event); e public.events; r public.event_responses;
begin
  if c is null then return null; end if;
  select * into e from public.events where id = p_event;
  select * into r from public.event_responses where event_id = p_event and person_id = app.me();
  return jsonb_build_object('id', e.id, 'title', e.title, 'starts_at', e.starts_at, 'place', e.place, 'body', e.body, 'answer_until', e.answer_until,
    'canceled', e.canceled_at is not null, 'started', e.starts_at <= now(), 'closed', e.starts_at <= now() or coalesce(app.today() > e.answer_until, false),
    'answer', r.answer, 'attended', r.attended, 'counts', app.event_counts(p_event, c),
    'manage', app.has_role(c, array['president', 'secretary']), 'host', e.club_id = c,
    'going', coalesce((select jsonb_agg(jsonb_build_object('person_id', p.id, 'name', p.name, 'title', app.titles(p.id, c),
        'has_photo', 'photo' = any (v.items) and p.photo_path is not null) order by p.name)
      from public.event_responses x join public.people p on p.id = x.person_id
      cross join lateral (select y.items from app.visible(p.id, array['self', 'club']) y limit 1) v
      where x.event_id = p_event and x.club_id = c and x.answer = 'yes' and x.person_id <> app.me()), '[]'));
end $$;

create function app.put_answer(p_event uuid, p_club uuid, p_person uuid, p_answer text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_answer is null or p_answer not in ('yes', 'no') then raise exception '참석이나 불참을 골라 주세요.'; end if;
  insert into public.event_responses (event_id, club_id, person_id, answer) values (p_event, p_club, p_person, p_answer)
  on conflict (event_id, person_id) do update set answer = excluded.answer;
end $$;
create function public.answer_event(p_event uuid, p_answer text) returns void language plpgsql security definer set search_path = '' as $$
declare c uuid := app.event_club(p_event); e public.events;
begin
  if c is null then raise exception '볼 수 없는 행사입니다.' using errcode = '42501'; end if;
  select * into e from public.events where id = p_event;
  if e.canceled_at is not null then raise exception '취소된 행사입니다.'; end if;
  if e.starts_at <= now() then raise exception '이미 시작한 행사입니다.'; end if;
  if app.today() > e.answer_until then raise exception '답변 마감이 지났습니다. 총무에게 직접 알려 주세요.'; end if;
  perform app.put_answer(p_event, c, app.me(), p_answer);
end $$;

-- 총무가 관리하는 행사인지 확인하고 클럽을 돌려준다
create function app.manage_event(p_event uuid, p_host boolean default false) returns uuid language plpgsql stable security definer set search_path = '' as $$
declare c uuid := app.event_club(p_event);
begin
  perform app.require_role(c, array['president', 'secretary']);
  if p_host and not exists (select 1 from public.events where id = p_event and club_id = c) then raise exception '행사를 연 클럽만 할 수 있습니다.' using errcode = '42501'; end if;
  return c;
end $$;

create function public.save_event(p_club uuid, p_event uuid, d jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare r uuid; s timestamptz; u date;
begin
  if p_event is null then perform app.require_role(p_club, array['president', 'secretary']);
  elsif app.manage_event(p_event, true) <> p_club then raise exception '이 일을 할 권한이 없습니다.' using errcode = '42501'; end if;
  if app.txt(d, 'title') is null then raise exception '행사 이름을 적어 주세요.'; end if;
  begin s := app.txt(d, 'starts_at')::timestamptz; u := app.txt(d, 'answer_until')::date;
  exception when others then raise exception '날짜와 시간을 다시 확인해 주세요.'; end;
  if s is null then raise exception '날짜와 시간을 골라 주세요.'; end if;
  if u > (s at time zone 'Asia/Seoul')::date then raise exception '답변 마감은 행사 날짜보다 늦을 수 없습니다.'; end if;
  if p_event is null then
    insert into public.events (club_id, title, starts_at, place, body, answer_until)
    values (p_club, left(app.txt(d, 'title'), 100), s, left(app.txt(d, 'place'), 200), app.long_txt(d, 'body'), u) returning id into r;
  else
    update public.events set title = left(app.txt(d, 'title'), 100), starts_at = s, place = left(app.txt(d, 'place'), 200), body = app.long_txt(d, 'body'), answer_until = u
    where id = p_event returning id into r;
  end if;
  perform app.log(p_club, case when p_event is null then 'add_event' else 'edit_event' end, null, left(app.txt(d, 'title'), 100));
  return r;
end $$;
create function public.cancel_event(p_event uuid, p_on boolean) returns void language plpgsql security definer set search_path = '' as $$
declare c uuid := app.manage_event(p_event, true);
begin
  if p_on and exists (select 1 from public.event_responses where event_id = p_event and attended) then raise exception '출석을 적은 행사는 취소할 수 없습니다.'; end if;
  update public.events set canceled_at = case when p_on then now() end where id = p_event;
  perform app.log(c, case when p_on then 'cancel_event' else 'reopen_event' end, null, (select title from public.events where id = p_event));
end $$;
create function public.remove_event(p_event uuid) returns void language plpgsql security definer set search_path = '' as $$
declare c uuid := app.manage_event(p_event, true); t text;
begin
  if exists (select 1 from public.event_responses where event_id = p_event) then raise exception '답변이나 출석이 있는 행사는 지울 수 없습니다. 대신 취소해 주세요.'; end if;
  delete from public.events where id = p_event returning title into t;
  perform app.log(c, 'remove_event', null, t);
end $$;

create function public.event_roster(p_event uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c uuid := app.manage_event(p_event);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('person_id', p.id, 'name', p.name, 'title', app.titles(p.id, c), 'phone', p.phone, 'status', m.status,
      'answer', r.answer, 'attended', coalesce(r.attended, false), 'push', exists (select 1 from public.push_subscriptions s where s.person_id = p.id)) order by p.name)
    from public.memberships m join public.people p on p.id = m.person_id
    left join public.event_responses r on r.event_id = p_event and r.person_id = p.id
    where m.club_id = c and m.status <> 'withdrawn'), '[]');
end $$;
create function public.admin_answer(p_event uuid, p_person uuid, p_answer text) returns void language plpgsql security definer set search_path = '' as $$
declare c uuid := app.manage_event(p_event);
begin
  perform app.member_or_fail(c, p_person);
  if exists (select 1 from public.events where id = p_event and canceled_at is not null) then raise exception '취소된 행사입니다.'; end if;
  perform app.put_answer(p_event, c, p_person, p_answer);
end $$;
create function public.set_attendance(p_event uuid, p_persons uuid[], p_on boolean) returns void language plpgsql security definer set search_path = '' as $$
declare c uuid := app.manage_event(p_event); e public.events; x uuid;
begin
  select * into e from public.events where id = p_event;
  if e.canceled_at is not null then raise exception '취소된 행사입니다.'; end if;
  if (e.starts_at at time zone 'Asia/Seoul')::date > app.today() then raise exception '출석은 행사 날부터 적을 수 있습니다.'; end if;
  foreach x in array p_persons loop
    perform app.member_or_fail(c, x);
    insert into public.event_responses (event_id, club_id, person_id, attended) values (p_event, c, x, p_on)
    on conflict (event_id, person_id) do update set attended = excluded.attended;
  end loop;
end $$;

-- 회원별 출석. 출석을 한 번이라도 적은 우리 클럽 행사만 세고, 입회 전 행사는 뺀다.
create function app.attendance(p_club uuid, p_term uuid, p_person uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('total', count(*), 'attended', count(*) filter (where exists (
      select 1 from public.event_responses r where r.event_id = e.id and r.person_id = p_person and r.attended)))
  from public.events e join public.terms t on t.id = p_term and (e.starts_at at time zone 'Asia/Seoul')::date between t.starts_on and t.ends_on
  join public.memberships m on m.club_id = p_club and m.person_id = p_person and m.status <> 'withdrawn'
  where e.club_id = p_club and e.canceled_at is null and (e.starts_at at time zone 'Asia/Seoul')::date >= coalesce(m.joined_on, '-infinity')
    and exists (select 1 from public.event_responses r where r.event_id = e.id and r.club_id = p_club and r.attended)
$$;
create function public.my_attendance(p_club uuid) returns jsonb language sql security definer set search_path = '' as
$$ select case when app.in_club(p_club) then app.attendance(p_club, app.current_term(), app.me()) end $$;
create function public.attendance_list(p_club uuid, p_term uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_role(p_club, array['president', 'secretary']);
  return coalesce((select jsonb_agg(jsonb_build_object('person_id', p.id, 'name', p.name) || app.attendance(p_club, p_term, p.id) order by p.name)
    from public.memberships m join public.people p on p.id = m.person_id where m.club_id = p_club and m.status <> 'withdrawn'), '[]');
end $$;

-- 소식 ------------------------------------------------------------------
create function public.save_notice(p_club uuid, p_notice uuid, d jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare r uuid; about uuid := app.txt(d, 'about_person')::uuid; k text := coalesce(app.txt(d, 'kind'), 'notice');
begin
  perform app.require_role(p_club, array['president', 'secretary']);
  if app.txt(d, 'title') is null then raise exception '제목을 적어 주세요.'; end if;
  if k not in ('notice', 'family', 'service') then raise exception '소식 종류를 골라 주세요.'; end if;
  if about is not null then perform app.member_or_fail(p_club, about); end if;
  if p_notice is null then
    insert into public.notices (club_id, kind, title, body, about_person) values (p_club, k, left(app.txt(d, 'title'), 100), app.long_txt(d, 'body'), about) returning id into r;
  else
    update public.notices set kind = k, title = left(app.txt(d, 'title'), 100), body = app.long_txt(d, 'body'), about_person = about where id = p_notice and club_id = p_club returning id into r;
    if r is null then raise exception '없는 소식입니다.'; end if;
  end if;
  perform app.log(p_club, case when p_notice is null then 'add_notice' else 'edit_notice' end, null, left(app.txt(d, 'title'), 100));
  return r;
end $$;
create function public.remove_notice(p_club uuid, p_notice uuid) returns void language plpgsql security definer set search_path = '' as $$
declare t text;
begin
  perform app.require_role(p_club, array['president', 'secretary']);
  delete from public.notices where id = p_notice and club_id = p_club returning title into t;
  if t is null then raise exception '없는 소식입니다.'; end if;
  perform app.log(p_club, 'remove_notice', null, t);
end $$;

-- 앱 알림 ----------------------------------------------------------------
-- 서버가 이 주소로 신호를 보내므로 휴대폰 제조사와 브라우저 회사의 주소만 받는다
create function public.save_push(p_endpoint text, p_key text, p_auth text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if app.me() is null then raise exception '로그인이 필요합니다.' using errcode = '42501'; end if;
  if p_endpoint is null or length(p_endpoint) > 1000 or p_endpoint !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/'
     or p_key !~ '^[A-Za-z0-9_-]{80,100}$' or p_auth !~ '^[A-Za-z0-9_-]{16,40}$' then raise exception '이 휴대폰에서는 알림을 켤 수 없습니다.'; end if;
  insert into public.push_subscriptions (person_id, endpoint, p256dh, auth) values (app.me(), p_endpoint, p_key, p_auth)
  on conflict (endpoint) do update set person_id = excluded.person_id, p256dh = excluded.p256dh, auth = excluded.auth;
  delete from public.push_subscriptions where id in (select id from public.push_subscriptions where person_id = app.me() order by created_at desc offset 5);
end $$;
create function public.remove_push(p_endpoint text) returns void language sql security definer set search_path = '' as
$$ delete from public.push_subscriptions where endpoint = p_endpoint and person_id = app.me() $$;

-- 누구에게 무엇을 보낼지는 DB가 정한다. 서버는 줄 세워진 것을 보내기만 한다.
create function public.queue_push(p_kind text, p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare c uuid; b uuid := gen_random_uuid(); e public.events; n public.notices; t text; m text; u text; people uuid[]; reach int;
begin
  if p_kind = 'notice' then
    select * into n from public.notices where id = p_id; c := n.club_id;
    perform app.require_role(c, array['president', 'secretary']);
    t := n.title; m := case n.kind when 'family' then '경조사 소식입니다' when 'service' then '봉사 소식입니다' else '새 공지입니다' end; u := '/news/' || p_id;
  elsif p_kind in ('event_new', 'event_remind', 'event_cancel') then
    c := app.manage_event(p_id, p_kind <> 'event_remind');
    select * into e from public.events where id = p_id for update;
    if (p_kind = 'event_cancel') <> (e.canceled_at is not null) then raise exception '취소된 행사입니다.'; end if;
    if e.starts_at <= now() then raise exception '이미 시작한 행사입니다.'; end if;
    if p_kind = 'event_remind' then
      if e.reminded_at > now() - interval '1 hour' then raise exception '알림을 보낸 지 한 시간이 지나지 않았습니다.'; end if;
      update public.events set reminded_at = now() where id = p_id;
    end if;
    t := e.title; u := '/events/' || p_id;
    m := to_char(e.starts_at at time zone 'Asia/Seoul', 'FMMM"월 "FMDD"일"') || case p_kind when 'event_cancel' then ' 행사가 취소되었습니다' else ', 참석 여부를 알려 주세요' end;
  else raise exception '알 수 없는 요청입니다.'; end if;
  select coalesce(array_agg(x.person_id), '{}') into people from public.memberships x where x.club_id = c and x.status = 'active' and x.person_id <> app.me()
    and (p_kind <> 'event_remind' or not exists (select 1 from public.event_responses r where r.event_id = p_id and r.person_id = x.person_id and r.answer is not null));
  insert into app.push_outbox (batch, sub_id, title, body, url) select b, s.id, t, m, u from public.push_subscriptions s where s.person_id = any (people);
  select count(distinct person_id) into reach from public.push_subscriptions where person_id = any (people);
  return jsonb_build_object('batch', b, 'reach', reach, 'missing', cardinality(people) - reach);
end $$;
create function public.push_take(p_batch uuid) returns table (endpoint text, p256dh text, auth text, person_id uuid, title text, body text, url text)
language sql security definer set search_path = '' as $$
  with d as (delete from app.push_outbox where batch = p_batch or at < now() - interval '1 day' returning *)
  select s.endpoint, s.p256dh, s.auth, s.person_id, d.title, d.body, d.url from d join public.push_subscriptions s on s.id = d.sub_id where d.batch = p_batch
$$;
create function public.push_gone(p_endpoints text[]) returns void language sql security definer set search_path = '' as
$$ delete from public.push_subscriptions where endpoint = any (p_endpoints) $$;

-- 회비 ------------------------------------------------------------------
create function public.dues_people(p_club uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_role(p_club, array['president', 'treasurer']);
  return coalesce((select jsonb_agg(jsonb_build_object('person_id', p.id, 'name', p.name, 'member_type', m.member_type, 'status', m.status) order by p.name)
    from public.memberships m join public.people p on p.id = m.person_id where m.club_id = p_club and m.status <> 'withdrawn'), '[]');
end $$;
create function public.add_dues(p_club uuid, p_term uuid, p_title text, p_amount int, p_due date, p_persons uuid[]) returns jsonb language plpgsql security definer set search_path = '' as $$
declare n int; x uuid;
begin
  perform app.require_role(p_club, array['president', 'treasurer']);
  if nullif(btrim(p_title), '') is null then raise exception '회비 이름을 적어 주세요.'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 100000000 then raise exception '금액을 다시 확인해 주세요.'; end if;
  if coalesce(cardinality(p_persons), 0) = 0 then raise exception '회원을 한 명 이상 골라 주세요.'; end if;
  foreach x in array p_persons loop perform app.member_or_fail(p_club, x); end loop;
  insert into public.dues_charges (club_id, person_id, person_name, term_id, title, amount, due_on)
  select p_club, p.id, p.name, p_term, left(btrim(p_title), 100), p_amount, p_due from public.people p where p.id = any (p_persons)
  on conflict (club_id, term_id, person_id, title) do nothing;
  get diagnostics n = row_count;
  perform app.log(p_club, 'add_dues', null, format('%s, %s명, %s원', left(btrim(p_title), 100), n, p_amount));
  return jsonb_build_object('added', n, 'skipped', (select count(distinct y) from unnest(p_persons) y) - n);
end $$;
create function app.manage_charge(p_charge uuid) returns public.dues_charges language plpgsql security definer set search_path = '' as $$
declare c public.dues_charges;
begin
  select * into c from public.dues_charges where id = p_charge for update;
  perform app.require_role(c.club_id, array['president', 'treasurer']);
  return c;
end $$;
create function public.add_payment(p_charge uuid, p_amount int, p_paid_on date, p_memo text default null) returns void language plpgsql security definer set search_path = '' as $$
declare c public.dues_charges := app.manage_charge(p_charge); rest int;
begin
  rest := c.amount - coalesce((select sum(amount) from public.dues_payments where charge_id = p_charge), 0);
  if rest <= 0 then raise exception '이미 다 낸 회비입니다.'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > rest then raise exception '남은 금액은 %원입니다. 금액을 다시 확인해 주세요.', to_char(rest, 'FM999,999,999'); end if;
  if p_paid_on is null or p_paid_on > app.today() then raise exception '낸 날짜를 다시 확인해 주세요.'; end if;
  insert into public.dues_payments (charge_id, amount, paid_on, memo) values (p_charge, p_amount, p_paid_on, nullif(left(btrim(p_memo), 200), ''));
  perform app.log(c.club_id, 'add_payment', c.person_id, format('%s, %s원', c.title, p_amount));
end $$;
create function public.pay_in_full(p_charges uuid[], p_paid_on date) returns int language plpgsql security definer set search_path = '' as $$
declare x uuid; c public.dues_charges; rest int; n int := 0;
begin
  if coalesce(cardinality(p_charges), 0) = 0 then raise exception '회원을 한 명 이상 골라 주세요.'; end if;
  foreach x in array p_charges loop
    c := app.manage_charge(x);
    rest := c.amount - coalesce((select sum(amount) from public.dues_payments where charge_id = x), 0);
    if rest > 0 then perform public.add_payment(x, rest, p_paid_on, null); n := n + 1; end if;
  end loop;
  return n;
end $$;
create function public.remove_payment(p_payment uuid) returns void language plpgsql security definer set search_path = '' as $$
declare y public.dues_payments; c public.dues_charges;
begin
  select * into y from public.dues_payments where id = p_payment;
  c := app.manage_charge(y.charge_id);
  delete from public.dues_payments where id = p_payment;
  perform app.log(c.club_id, 'remove_payment', c.person_id, format('%s, %s원', c.title, y.amount));
end $$;
create function public.remove_charge(p_charge uuid) returns void language plpgsql security definer set search_path = '' as $$
declare c public.dues_charges := app.manage_charge(p_charge);
begin
  if exists (select 1 from public.dues_payments where charge_id = p_charge) then raise exception '낸 기록이 있는 회비는 지울 수 없습니다. 낸 기록을 먼저 지워 주세요.'; end if;
  delete from public.dues_charges where id = p_charge;
  perform app.log(c.club_id, 'remove_charge', c.person_id, format('%s, %s원', c.title, c.amount));
end $$;

-- 회기 교체 --------------------------------------------------------------
create function app.next_term() returns uuid language plpgsql security definer set search_path = '' as $$
declare s date; r uuid;
begin
  select (starts_on + interval '1 year')::date into s from public.terms where id = app.current_term();
  insert into public.terms (starts_on) values (s) on conflict (starts_on) do nothing;
  select id into r from public.terms where starts_on = s;
  return r;
end $$;
-- 다음 회기 명단은 준비하는 동안 회장과 총무만 본다
drop function public.club_terms_list(uuid);
create function public.club_terms_list(p_club uuid) returns table (term_id uuid, label text, ordinal int, slogan text, is_current boolean, is_next boolean)
language sql stable security definer set search_path = '' as $$
  select t.id, app.term_label(t.id), k.ordinal, k.slogan, app.today() between t.starts_on and t.ends_on, t.starts_on > app.today()
  from public.terms t left join public.club_terms k on k.term_id = t.id and k.club_id = p_club
  where (app.in_club(p_club) or app.linked_to_me(p_club))
    and (t.starts_on <= app.today() or app.has_role(p_club, array['president', 'secretary']))
    and (app.today() between t.starts_on and t.ends_on or k.club_id is not null or exists (select 1 from public.positions o where o.term_id = t.id and o.club_id = p_club)
      or exists (select 1 from public.dues_charges d where d.term_id = t.id and d.club_id = p_club))
  order by t.starts_on desc
$$;
create function app.term_open(p_term uuid, p_club uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.terms where id = p_term and starts_on <= app.today()) or app.has_role(p_club, array['president', 'secretary'])
$$;
alter function public.club_org(uuid, uuid) rename to club_org_all;
alter function public.club_org_all(uuid, uuid) set schema app;
create function public.club_org(p_club uuid, p_term uuid) returns jsonb language sql stable security definer set search_path = '' as
$$ select case when app.term_open(p_term, p_club) then app.club_org_all(p_club, p_term) else '[]'::jsonb end $$;

create function public.start_next_term(p_club uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare cur uuid := app.current_term(); nxt uuid := app.next_term();
begin
  perform app.require_role(p_club, array['president', 'secretary']);
  insert into public.club_terms (club_id, term_id, ordinal) values (p_club, nxt, (select ordinal + 1 from public.club_terms where club_id = p_club and term_id = cur)) on conflict do nothing;
  if found then perform app.log(p_club, 'start_term', null, app.term_label(nxt)); end if;
  return nxt;
end $$;
-- 지금 회장은 직전회장으로, 이사와 감사와 위원회는 그대로 가져온다. 나머지 집행부는 새로 넣는다.
create function public.copy_officers(p_club uuid) returns int language plpgsql security definer set search_path = '' as $$
declare cur uuid := app.current_term(); nxt uuid := app.next_term(); n int;
begin
  perform app.require_role(p_club, array['president', 'secretary']);
  if exists (select 1 from public.positions where club_id = p_club and term_id = nxt) then raise exception '이미 넣은 임원이 있습니다. 비어 있을 때만 가져올 수 있습니다.'; end if;
  insert into public.positions (term_id, person_id, person_name, club_id, grp, title, committee, sort)
  select nxt, o.person_id, p.name, p_club, o.grp, case when o.title = '회장' then '직전회장' else o.title end, o.committee, case when o.title = '회장' then app.title_sort('직전회장') else o.sort end
  from public.positions o join public.people p on p.id = o.person_id
  join public.memberships m on m.person_id = o.person_id and m.club_id = p_club and m.status <> 'withdrawn'
  where o.club_id = p_club and o.term_id = cur and (o.title = '회장' or o.grp in ('board', 'audit', 'committee'));
  get diagnostics n = row_count;
  perform app.log(p_club, 'copy_officers', null, n || '명');
  return n;
end $$;
create function public.save_club_term(p_club uuid, p_term uuid, p_ordinal int, p_slogan text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role(p_club, array['president', 'secretary']);
  if p_ordinal is not null and p_ordinal not between 1 and 999 then raise exception '몇 대인지 숫자로 적어 주세요.'; end if;
  insert into public.club_terms (club_id, term_id, ordinal, slogan) values (p_club, p_term, p_ordinal, nullif(left(btrim(p_slogan), 200), ''))
  on conflict (club_id, term_id) do update set ordinal = excluded.ordinal, slogan = excluded.slogan;
  perform app.log(p_club, 'edit_term', null, app.term_label(p_term));
end $$;
-- 이번 회기의 회장, 총무, 재무와 앱 권한을 가진 사람을 나란히 보여준다
create function public.handover_status(p_club uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare cur uuid := app.current_term();
begin
  perform app.require_role(p_club, array['president', 'secretary']);
  return (select jsonb_agg(jsonb_build_object('role', x.role, 'title', x.title,
      'officer', (select jsonb_build_object('person_id', p.id, 'name', p.name, 'joined', exists (select 1 from public.accounts a where a.person_id = p.id))
        from public.positions o join public.people p on p.id = o.person_id join public.memberships m on m.person_id = p.id and m.club_id = p_club and m.status <> 'withdrawn'
        where o.club_id = p_club and o.term_id = cur and o.title = x.title order by o.sort, p.name limit 1),
      'holders', coalesce((select jsonb_agg(jsonb_build_object('person_id', p.id, 'name', p.name) order by p.name)
        from public.club_roles r join public.people p on p.id = r.person_id where r.club_id = p_club and r.role = x.role and r.revoked_at is null), '[]')) order by x.o)
    from (values ('president', '회장', 1), ('secretary', '총무', 2), ('treasurer', '재무', 3)) x(role, title, o));
end $$;
-- 새 임원에게 권한을 주고 이전 임원의 권한을 빼는 일을 한 번에 한다. 하나라도 안 되면 아무것도 바뀌지 않는다.
create function public.hand_over(p_club uuid, p_president uuid, p_secretary uuid, p_treasurer uuid) returns void language plpgsql security definer set search_path = '' as $$
declare x record; q uuid;
begin
  perform app.require_role(p_club, array['president']);
  if p_president is null or p_secretary is null then raise exception '회장과 총무를 모두 골라 주세요.'; end if;
  for x in select * from (values ('president', p_president), ('secretary', p_secretary), ('treasurer', p_treasurer)) v(role, person) where v.person is not null loop
    perform app.member_or_fail(p_club, x.person);
    if not exists (select 1 from public.accounts where person_id = x.person) then
      raise exception '%님은 아직 앱에 가입하지 않았습니다. 먼저 가입하게 해 주세요.', (select name from public.people where id = x.person); end if;
    insert into public.club_roles (club_id, person_id, role) values (p_club, x.person, x.role) on conflict do nothing;
    if found then perform app.log(p_club, 'grant_role', x.person, x.role); end if;
    for q in update public.club_roles set revoked_at = now() where club_id = p_club and role = x.role and person_id <> x.person and revoked_at is null returning person_id loop
      perform app.log(p_club, 'revoke_role', q, x.role);
    end loop;
  end loop;
end $$;

-- 완전 삭제된 사람의 회비 기록은 회기가 끝나고 5년 뒤에 지운다 (기간은 전문가 확인 필요)
create or replace function app.purge_withdrawn(p_days int default 30) returns int language plpgsql security definer set search_path = '' as $$
declare r uuid; n int := 0;
begin
  for r in select m.person_id from public.memberships m group by 1
    having bool_and(m.status = 'withdrawn') and max(m.withdrawn_at) <= now() - make_interval(days => p_days) loop
    perform app.erase(r); n := n + 1;
  end loop;
  delete from public.audit_logs where at < now() - interval '2 years';
  delete from public.dues_charges c using public.terms t where t.id = c.term_id and c.person_id is null and t.ends_on < app.today() - interval '5 years';
  return n;
end $$;

-- 실행 권한 ---------------------------------------------------------------
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'app' and p.proname in ('long_txt', 'event_club', 'event_counts', 'put_answer', 'manage_event', 'attendance', 'manage_charge', 'next_term', 'term_open', 'club_org_all', 'purge_withdrawn'))
       or (n.nspname = 'public' and p.proname in ('list_events', 'event_detail', 'answer_event', 'save_event', 'cancel_event', 'remove_event', 'event_roster', 'admin_answer', 'set_attendance', 'my_attendance', 'attendance_list',
         'save_notice', 'remove_notice', 'save_push', 'remove_push', 'queue_push', 'push_take', 'push_gone', 'dues_people', 'add_dues', 'add_payment', 'pay_in_full', 'remove_payment', 'remove_charge',
         'club_terms_list', 'club_org', 'start_next_term', 'copy_officers', 'save_club_term', 'handover_status', 'hand_over')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.nspname = 'public' and f.proname not in ('push_take', 'push_gone') then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
grant execute on function public.push_take(uuid), public.push_gone(text[]) to service_role;
