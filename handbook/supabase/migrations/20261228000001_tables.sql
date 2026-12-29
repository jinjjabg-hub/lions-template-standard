-- 자료 구조. 1단계에서 쓰지 않는 표(클럽 연결, 행사, 회비, 지구)도 미리 만들어 둔다.
-- 회원 정보는 표에서 직접 읽을 수 없다. 읽는 길은 20261228000002_access.sql 의 함수뿐이다.

create schema app;
revoke all on schema app from public;
grant usage on schema app to authenticated;

alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges revoke execute on functions from public;

create function app.today() returns date language sql stable set search_path = '' as
$$ select (now() at time zone 'Asia/Seoul')::date $$;

create function app.norm_phone(p text) returns text language sql immutable set search_path = '' as $$
  with d as (select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') v),
       n as (select case when v like '82%' then '0' || ltrim(substr(v, 3), '0') else v end v from d)
  select case when v ~ '^01[016789][0-9]{7,8}$' then v end from n
$$;

-- 이름에서 초성만 뽑는다. 김민수 -> ㄱㅁㅅ
create function app.choseong(p text) returns text language plpgsql immutable set search_path = '' as $$
declare r text := ''; ch text; c int;
begin
  foreach ch in array regexp_split_to_array(coalesce(p, ''), '') loop
    if ch = '' then continue; end if;
    c := ascii(ch);
    if c between 44032 and 55203 then
      r := r || substr('ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ', (c - 44032) / 588 + 1, 1);
    elsif ch <> ' ' then r := r || ch; end if;
  end loop;
  return r;
end $$;

-- 조직 ---------------------------------------------------------------
create table public.districts (id uuid primary key default gen_random_uuid(), name text not null);
create table public.regions (id uuid primary key default gen_random_uuid(), district_id uuid not null references public.districts, name text not null);
create table public.zones (id uuid primary key default gen_random_uuid(), region_id uuid not null references public.regions, name text not null);

create table public.clubs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  club_no text,
  founded_on date,
  zone_id uuid references public.zones,
  office_address text, office_phone text, office_fax text, office_email text,
  meeting_note text,
  dues_account text,
  link_labels jsonb not null default '{"sister":"자매클럽","sponsor":"스폰서 클럽","partner":"협력 클럽"}',
  created_at timestamptz not null default now()
);

create table public.terms (
  id uuid primary key default gen_random_uuid(),
  starts_on date not null unique check (extract(month from starts_on) = 7 and extract(day from starts_on) = 1),
  ends_on date generated always as ((starts_on + interval '1 year' - interval '1 day')::date) stored
);
-- 클럽마다 다른 "제67대"와 회장 지침
create table public.club_terms (
  club_id uuid references public.clubs on delete cascade, term_id uuid references public.terms,
  ordinal int, slogan text, primary key (club_id, term_id)
);
-- 지대 편성이 바뀌어도 지난 조직도가 남도록 회기별로 적는다
create table public.club_zone_terms (
  club_id uuid references public.clubs on delete cascade, term_id uuid references public.terms,
  zone_id uuid not null references public.zones, primary key (club_id, term_id)
);

-- 사람 ---------------------------------------------------------------
create table public.people (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  name_hanja text, name_en text,
  choseong text generated always as (app.choseong(name)) stored,
  photo_path text,
  phone text check (phone = app.norm_phone(phone)),
  email text,
  birth_date date, birth_lunar boolean not null default false,
  home_address text, home_phone text,
  company text, industry text, work_address text, work_phone text, work_fax text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index on public.people (phone);

-- 배우자는 회원이 아닌 제3자라 따로 둔다. 본인 동의를 받았다고 적은 때만 저장한다.
create table public.spouses (
  person_id uuid primary key references public.people on delete cascade,
  name text not null, phone text, birth_date date, birth_lunar boolean not null default false,
  photo_path text, -- 배우자 사진
  consented_on date not null
);

create table public.accounts (
  user_id uuid primary key references auth.users on delete cascade,
  person_id uuid not null unique references public.people on delete cascade,
  created_at timestamptz not null default now()
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people on delete cascade,
  club_id uuid not null references public.clubs on delete cascade,
  status text not null default 'active' check (status in ('active', 'leave', 'withdrawn')),
  member_type text not null default '정회원' check (member_type in ('정회원', '자유회원', '명예회원', '우대회원', '평생회원', '원로회원')),
  joined_on date, sponsor_name text,
  paper_consent_on date,
  withdrawn_at timestamptz,
  created_at timestamptz not null default now(),
  check ((status = 'withdrawn') = (withdrawn_at is not null))
);
create unique index memberships_current on public.memberships (person_id, club_id) where status <> 'withdrawn';
create index on public.memberships (club_id, status);

-- 직책은 회기마다 새 줄. 사람 자료를 지워도 이름은 클럽 연혁으로 남는다.
create table public.positions (
  id uuid primary key default gen_random_uuid(),
  term_id uuid not null references public.terms,
  person_id uuid references public.people on delete set null,
  person_name text not null,
  club_id uuid references public.clubs on delete cascade,
  zone_id uuid references public.zones, region_id uuid references public.regions, district_id uuid references public.districts,
  grp text not null default 'exec' check (grp in ('exec', 'board', 'audit', 'committee', 'other')),
  title text not null, committee text, sort int not null default 100,
  show_linked boolean not null default false,  -- 연결 클럽에 이름을 보여도 된다고 본인이 동의했나
  check (num_nonnulls(club_id, zone_id, region_id, district_id) = 1)
);
create index on public.positions (club_id, term_id);
create index on public.positions (person_id);

-- 앱 관리 권한. 직책과 따로 둔다.
create table public.club_roles (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  person_id uuid not null references public.people on delete cascade,
  role text not null check (role in ('president', 'secretary', 'treasurer')),
  granted_at timestamptz not null default now(), revoked_at timestamptz
);
create unique index club_roles_current on public.club_roles (club_id, person_id, role) where revoked_at is null;

-- 공개 범위 ------------------------------------------------------------
create table app.items (item text primary key, default_scope text not null, sort int not null);
insert into app.items values
  ('name', 'club', 1), ('photo', 'club', 2), ('phone', 'club', 3), ('business', 'club', 4),
  ('email', 'club', 5), ('birthday', 'club', 6), ('home', 'private', 7), ('spouse', 'club', 8);
create function app.rank(p text) returns int language sql immutable set search_path = '' as
$$ select case p when 'private' then 0 when 'club' then 1 when 'linked' then 2 when 'district' then 3 end $$;

create table public.privacy_settings (
  person_id uuid references public.people on delete cascade,
  item text references app.items,
  scope text not null check (scope in ('private', 'club', 'linked', 'district')),
  updated_at timestamptz not null default now(),
  primary key (person_id, item),
  check (not (item = 'name' and scope = 'private')),
  check (not (item = 'spouse' and scope in ('linked', 'district')))
);

create table public.consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete cascade,
  kind text not null check (kind in ('privacy', 'other_clubs')),
  version text not null, agreed_at timestamptz not null default now()
);

-- 클럽 연결 (화면은 3단계) ------------------------------------------------
create table public.club_links (
  id uuid primary key default gen_random_uuid(),
  from_club uuid not null references public.clubs on delete cascade,
  to_club uuid not null references public.clubs on delete cascade,
  kind text not null check (kind in ('sister', 'sponsor', 'partner')),
  sponsor_club uuid references public.clubs,
  status text not null default 'requested' check (status in ('requested', 'connected', 'rejected', 'ended')),
  requested_at timestamptz not null default now(), decided_at timestamptz, ended_at timestamptz,
  check (from_club <> to_club),
  check ((kind = 'sponsor') = (sponsor_club is not null)),
  check (sponsor_club is null or sponsor_club in (from_club, to_club))
);
create unique index club_links_open on public.club_links (least(from_club, to_club), greatest(from_club, to_club))
  where status in ('requested', 'connected');
-- club_id 클럽이 상대(연결 하나 또는 지구 하나)에게 보여주기로 한 항목
create table public.club_link_shares (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  link_id uuid references public.club_links on delete cascade,
  district_id uuid references public.districts on delete cascade,
  item text not null check (item in ('name', 'photo', 'phone', 'business', 'email', 'birthday', 'home', 'officers')),
  check (num_nonnulls(link_id, district_id) = 1),
  unique nulls not distinct (club_id, link_id, district_id, item)
);

-- 가입 ----------------------------------------------------------------
create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  token_hash text not null unique, expires_at timestamptz not null, revoked_at timestamptz,
  created_by uuid references public.people on delete set null, created_at timestamptz not null default now()
);
create table public.signup_requests (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  name text not null, phone text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(), decided_at timestamptz,
  decided_by uuid references public.people on delete set null
);
create unique index signup_pending on public.signup_requests (club_id, user_id) where status = 'pending';

-- 운영 (화면은 2단계) ---------------------------------------------------
create table public.events (
  id uuid primary key default gen_random_uuid(), club_id uuid not null references public.clubs on delete cascade,
  title text not null, starts_at timestamptz not null, place text, body text, created_at timestamptz not null default now()
);
create table public.event_clubs (
  event_id uuid references public.events on delete cascade, club_id uuid references public.clubs on delete cascade, primary key (event_id, club_id)
);
create table public.event_responses (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  club_id uuid not null references public.clubs on delete cascade,
  person_id uuid references public.people on delete set null,
  answer text check (answer in ('yes', 'no')), attended boolean,
  unique (event_id, person_id)
);
create table public.notices (
  id uuid primary key default gen_random_uuid(), club_id uuid not null references public.clubs on delete cascade,
  kind text not null default 'notice' check (kind in ('notice', 'family', 'service')),
  audience text not null default 'club' check (audience in ('club', 'linked')),
  title text not null, body text, created_at timestamptz not null default now()
);
create table public.dues_charges (
  id uuid primary key default gen_random_uuid(), club_id uuid not null references public.clubs on delete cascade,
  person_id uuid references public.people on delete set null, person_name text not null,
  term_id uuid not null references public.terms, title text not null, amount int not null check (amount > 0), due_on date
);
create table public.dues_payments (
  id uuid primary key default gen_random_uuid(), charge_id uuid not null references public.dues_charges on delete cascade,
  amount int not null check (amount <> 0), paid_on date not null, memo text
);
create table public.private_notes (
  author_id uuid references public.people on delete cascade,
  person_id uuid references public.people on delete cascade,
  body text not null check (length(body) <= 2000), updated_at timestamptz not null default now(),
  primary key (author_id, person_id)
);

-- 종이 수첩의 윤리강령, 헌장, 규정, 연혁 같은 글
create table public.club_documents (
  id uuid primary key default gen_random_uuid(), club_id uuid not null references public.clubs on delete cascade,
  category text not null, title text not null, body text not null, sort int not null default 100,
  updated_at timestamptz not null default now()
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  club_id uuid references public.clubs on delete cascade,
  actor_id uuid references public.people on delete set null, actor_name text,
  action text not null, target_person uuid references public.people on delete set null, detail text,
  at timestamptz not null default now()
);
create index on public.audit_logs (club_id, at desc);
create index on public.audit_logs (target_person, at desc);

create table app.phone_searches (person_id uuid not null references public.people on delete cascade, at timestamptz not null default now());
create index on app.phone_searches (person_id, at);
-- 사람을 지울 때 사진 파일도 지우도록 적어 두는 곳
create table app.photo_trash (path text primary key, at timestamptz not null default now());

-- 새로 생긴 표에는 예외 없이 잠금장치를 건다
do $$ declare t record; begin
  for t in select schemaname, tablename from pg_tables where schemaname in ('public', 'app') loop
    execute format('alter table %I.%I enable row level security', t.schemaname, t.tablename);
    execute format('revoke all on %I.%I from public, anon, authenticated', t.schemaname, t.tablename);
  end loop;
end $$;
grant select on all tables in schema app to service_role;
grant delete on app.photo_trash to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 2097152, array['image/webp']);
