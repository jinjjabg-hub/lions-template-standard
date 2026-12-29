-- 회원이 쓰는 조회 창구

create function app.titles(p_person uuid, p_club uuid) returns text language sql stable security definer set search_path = '' as $$
  select string_agg(case when p.committee is not null then p.committee || ' ' || p.title else p.title end, ', ' order by p.sort)
  from public.positions p join public.terms t on t.id = p.term_id
  where p.person_id = p_person and p.club_id = p_club and app.today() between t.starts_on and t.ends_on
$$;

create function public.whoami() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'person_id', app.me(),
    'name', (select name from public.people where id = app.me()),
    'clubs', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'roles',
        coalesce((select jsonb_agg(r.role) from public.club_roles r where r.club_id = c.id and r.person_id = m.person_id and r.revoked_at is null), '[]'))
        order by m.created_at)
      from public.memberships m join public.clubs c on c.id = m.club_id where m.person_id = app.me() and m.status <> 'withdrawn'), '[]'),
    'pending', (select c.name from public.signup_requests s join public.clubs c on c.id = s.club_id where s.user_id = auth.uid() and s.status = 'pending' limit 1),
    'has_links', exists (select 1 from public.memberships m join public.club_links l on m.club_id in (l.from_club, l.to_club)
      where m.person_id = app.me() and m.status <> 'withdrawn' and l.status = 'connected'))
$$;

create function app.rels(p_scope text) returns text[] language sql immutable set search_path = '' as $$
  select case p_scope when 'linked' then array['linked'] when 'district' then array['self', 'club', 'linked', 'district'] else array['self', 'club'] end
$$;

create function public.search_members(p_q text default '', p_scope text default 'club', p_industry text default null, p_limit int default 100, p_offset int default 0)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare q text := btrim(coalesce(p_q, '')); digits text := regexp_replace(coalesce(p_q, ''), '[^0-9]', '', 'g'); pat text; mode text; res jsonb;
begin
  if app.me() is null then return '[]'; end if;
  mode := case when q = '' then 'all' when q ~ '^[0-9 -]+$' then 'phone' when q ~ '^[ㄱ-ㅎ ]+$' then 'cho' else 'text' end;
  if mode = 'phone' then
    if length(digits) < 4 then return '[]'; end if;
    -- 번호를 하나씩 넣어 알아내는 것을 막는다
    delete from app.phone_searches where person_id = app.me() and at < now() - interval '1 day';
    if (select count(*) filter (where at > now() - interval '1 minute') >= 20 or count(*) >= 200 from app.phone_searches where person_id = app.me()) then
      raise exception '번호 검색을 너무 많이 했습니다. 잠시 뒤에 다시 해 주세요.';
    end if;
    insert into app.phone_searches (person_id) values (app.me());
  end if;
  pat := '%' || replace(replace(replace(case mode when 'cho' then replace(q, ' ', '') else q end, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  select coalesce(jsonb_agg(to_jsonb(x) - 'sort_name'), '[]') into res from (
    select p.id as person_id, p.name, c.name as club_name, app.titles(p.id, c.id) as title, v.rel, v.joined,
           case when 'phone' = any (v.items) then p.phone end as phone,
           case when 'business' = any (v.items) then p.company end as company,
           case when 'business' = any (v.items) then p.industry end as industry,
           ('photo' = any (v.items) and p.photo_path is not null) as has_photo, p.name as sort_name
    from app.visible(null, app.rels(p_scope)) v
    join public.people p on p.id = v.person_id join public.clubs c on c.id = v.club_id
    where (p_industry is null or ('business' = any (v.items) and p.industry = p_industry))
      and case mode
        when 'all' then true
        when 'phone' then 'phone' = any (v.items) and right(p.phone, length(digits)) = digits
        when 'cho' then p.choseong like pat
        else replace(p.name, ' ', '') ilike replace(pat, ' ', '') or ('business' = any (v.items) and (p.company ilike pat or p.industry ilike pat)) end
    order by p.name, p.id limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0)) x;
  return res;
end $$;

create function public.list_industries(p_scope text default 'club') returns table (industry text, members bigint)
language sql stable security definer set search_path = '' as $$
  select p.industry, count(distinct p.id) from app.visible(null, app.rels(p_scope)) v join public.people p on p.id = v.person_id
  where 'business' = any (v.items) and btrim(coalesce(p.industry, '')) <> '' group by 1 order by 2 desc, 1
$$;

-- 회원 카드. 볼 수 없는 항목은 이름표까지 통째로 빠진다.
create function public.member_card(p_person uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v record; it text[]; p public.people; m public.memberships; r jsonb;
begin
  select x.person_id, x.club_id, x.rel, x.joined, x.items into v from app.visible(p_person) x
    order by array_position(array['self', 'club', 'linked', 'district'], x.rel) limit 1;
  if not found then return null; end if;
  it := v.items;
  select * into p from public.people where id = p_person;
  select * into m from public.memberships where person_id = p_person and club_id = v.club_id and status <> 'withdrawn';
  r := jsonb_build_object('person_id', p.id, 'name', p.name, 'rel', v.rel, 'joined', v.joined,
    'club_name', (select name from public.clubs where id = v.club_id), 'title', app.titles(p.id, v.club_id),
    'has_photo', 'photo' = any (it) and p.photo_path is not null);
  if v.joined then
    r := r || jsonb_strip_nulls(jsonb_build_object('name_hanja', p.name_hanja, 'name_en', p.name_en, 'joined_year', extract(year from m.joined_on),
      'member_type', m.member_type, 'sponsor_name', case when v.rel in ('self', 'club') then m.sponsor_name end));
  end if;
  if 'phone' = any (it) and p.phone is not null then r := r || jsonb_build_object('phone', p.phone); end if;
  if 'phone' <> all (it) and p.phone is not null and v.rel = 'club' and app.has_role(v.club_id, array['president', 'secretary']) then
    r := r || jsonb_build_object('admin_phone', p.phone);  -- 회장, 총무에게만
  end if;
  if 'email' = any (it) then r := r || jsonb_strip_nulls(jsonb_build_object('email', p.email)); end if;
  if 'business' = any (it) then
    r := r || jsonb_strip_nulls(jsonb_build_object('company', p.company, 'industry', p.industry, 'work_address', p.work_address, 'work_phone', p.work_phone, 'work_fax', p.work_fax));
  end if;
  if 'birthday' = any (it) and p.birth_date is not null then
    r := r || jsonb_build_object('birthday', to_char(p.birth_date, 'MM-DD'), 'birth_lunar', p.birth_lunar);
  end if;
  if 'home' = any (it) then r := r || jsonb_strip_nulls(jsonb_build_object('home_address', p.home_address, 'home_phone', p.home_phone)); end if;
  if 'spouse' = any (it) then
    r := r || coalesce((select jsonb_strip_nulls(jsonb_build_object('spouse_name', s.name, 'spouse_phone', s.phone, 'has_spouse_photo', case when s.photo_path is not null then true end)) from public.spouses s where s.person_id = p.id), '{}');
  end if;
  return r || jsonb_build_object(
    'positions', coalesce((select jsonb_agg(jsonb_build_object('term', app.term_label(o.term_id), 'club', c.name,
        'title', case when o.committee is not null then o.committee || ' ' || o.title else o.title end) order by t.starts_on desc, o.sort)
      from public.positions o join public.terms t on t.id = o.term_id join public.clubs c on c.id = o.club_id where o.person_id = p.id and t.starts_on <= app.today()), '[]'),
    'together', coalesce((select jsonb_agg(jsonb_build_object('title', e.title, 'at', e.starts_at) order by e.starts_at desc)
      from public.event_responses a join public.event_responses b on b.event_id = a.event_id and b.person_id = p.id and b.attended
      join public.events e on e.id = a.event_id where a.person_id = app.me() and a.attended and p.id <> app.me()), '[]'));
end $$;

create function public.photo_path(p_person uuid) returns text language sql stable security definer set search_path = '' as $$
  select p.photo_path from public.people p where p.id = p_person and exists (select 1 from app.visible(p_person) v where 'photo' = any (v.items))
$$;

-- 조직 ----------------------------------------------------------------
create function public.club_terms_list(p_club uuid) returns table (term_id uuid, label text, ordinal int, slogan text, is_current boolean)
language sql stable security definer set search_path = '' as $$
  select t.id, app.term_label(t.id), k.ordinal, k.slogan, app.today() between t.starts_on and t.ends_on
  from public.terms t left join public.club_terms k on k.term_id = t.id and k.club_id = p_club
  where (app.in_club(p_club) or app.linked_to_me(p_club))
    and (app.today() between t.starts_on and t.ends_on or k.club_id is not null or exists (select 1 from public.positions o where o.term_id = t.id and o.club_id = p_club))
  order by t.starts_on desc
$$;

-- 우리 클럽은 모두, 연결 클럽은 "임원"을 보여주기로 했고 본인도 동의한 사람만
create function public.club_org(p_club uuid, p_term uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'grp', o.grp, 'title', o.title, 'committee', o.committee, 'name', o.person_name,
      'person_id', v.person_id, 'has_photo', coalesce('photo' = any (v.items) and p.photo_path is not null, false),
      'phone', case when 'phone' = any (v.items) then p.phone end) order by o.sort, o.committee, o.person_name), '[]')
  from public.positions o
  left join lateral (select x.person_id, x.items from app.visible(o.person_id) x where o.person_id is not null
    order by array_position(array['self', 'club', 'linked', 'district'], x.rel) limit 1) v on true
  left join public.people p on p.id = v.person_id
  where o.club_id = p_club and o.term_id = p_term
    and (app.in_club(p_club) or (o.show_linked and exists (
      select 1 from public.memberships m join public.club_links l on l.status = 'connected' and m.club_id in (l.from_club, l.to_club) and p_club in (l.from_club, l.to_club)
      join public.club_link_shares h on h.link_id = l.id and h.club_id = p_club and h.item = 'officers'
      where m.person_id = app.me() and m.status <> 'withdrawn' and m.club_id <> p_club)))
$$;

create function public.club_info(p_club uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(c) - 'zone_id' - 'created_at' - 'link_labels' || jsonb_build_object('members',
    (select count(*) from public.memberships m where m.club_id = c.id and m.status <> 'withdrawn'))
  from public.clubs c where c.id = p_club and app.in_club(p_club)
$$;

-- 내 정보 ---------------------------------------------------------------
create function public.my_profile() returns jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(p) - 'choseong' - 'photo_path' - 'created_at' - 'updated_at' || jsonb_build_object(
    'has_photo', p.photo_path is not null,
    'privacy', (select jsonb_object_agg(i.item, coalesce(s.scope, i.default_scope)) from app.items i left join public.privacy_settings s on s.item = i.item and s.person_id = p.id),
    'other_clubs_consent', exists (select 1 from public.consents where user_id = auth.uid() and kind = 'other_clubs'),
    'spouse', (select to_jsonb(s) - 'person_id' - 'photo_path' || jsonb_build_object('has_photo', s.photo_path is not null) from public.spouses s where s.person_id = p.id),
    'positions', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'title', coalesce(o.committee || ' ', '') || o.title, 'show_linked', o.show_linked) order by o.sort)
      from public.positions o join public.terms t on t.id = o.term_id where o.person_id = p.id and app.today() between t.starts_on and t.ends_on), '[]'),
    'viewed', coalesce((select jsonb_agg(x) from (select a.at, a.actor_name as who, a.action from public.audit_logs a
      where a.target_person = p.id and a.actor_id is distinct from p.id and a.action in ('view_private', 'edit_member') order by a.at desc limit 20) x), '[]'))
  from public.people p where p.id = app.me()
$$;

create function app.txt(p jsonb, k text) returns text language sql immutable set search_path = '' as
$$ select nullif(btrim(left(p ->> k, 300)), '') $$;

-- 들어온 칸만 고친다. 번호와 이름은 로그인·명단과 이어져 있어 총무가 고친다.
create function app.apply_profile(p_person uuid, d jsonb) returns void language sql security definer set search_path = '' as $$
  update public.people set
    name_hanja = case when d ? 'name_hanja' then app.txt(d, 'name_hanja') else name_hanja end,
    name_en = case when d ? 'name_en' then app.txt(d, 'name_en') else name_en end,
    email = case when d ? 'email' then app.txt(d, 'email') else email end,
    birth_date = case when d ? 'birth_date' then app.txt(d, 'birth_date')::date else birth_date end,
    birth_lunar = case when d ? 'birth_lunar' then coalesce((d ->> 'birth_lunar')::boolean, false) else birth_lunar end,
    home_address = case when d ? 'home_address' then app.txt(d, 'home_address') else home_address end,
    home_phone = case when d ? 'home_phone' then app.txt(d, 'home_phone') else home_phone end,
    company = case when d ? 'company' then app.txt(d, 'company') else company end,
    industry = case when d ? 'industry' then app.txt(d, 'industry') else industry end,
    work_address = case when d ? 'work_address' then app.txt(d, 'work_address') else work_address end,
    work_phone = case when d ? 'work_phone' then app.txt(d, 'work_phone') else work_phone end,
    work_fax = case when d ? 'work_fax' then app.txt(d, 'work_fax') else work_fax end,
    updated_at = now()
  where id = p_person
$$;

create function public.update_my_profile(d jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin
  if app.me() is null then raise exception '로그인이 필요합니다.'; end if;
  perform app.apply_profile(app.me(), d);
end $$;

create function public.save_my_spouse(p_name text, p_phone text, p_consented boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if app.me() is null then raise exception '로그인이 필요합니다.'; end if;
  if nullif(btrim(p_name), '') is null then delete from public.spouses where person_id = app.me(); return; end if;
  if not coalesce(p_consented, false) then raise exception '배우자 본인의 동의를 받은 뒤에 저장할 수 있습니다.'; end if;
  insert into public.spouses (person_id, name, phone, consented_on) values (app.me(), left(btrim(p_name), 50), app.norm_phone(p_phone), app.today())
  on conflict (person_id) do update set name = excluded.name, phone = excluded.phone, consented_on = excluded.consented_on;
end $$;

create function public.set_my_privacy(p_item text, p_scope text, p_agree boolean default false) returns void language plpgsql security definer set search_path = '' as $$
begin
  if app.me() is null then raise exception '로그인이 필요합니다.'; end if;
  if app.rank(p_scope) >= 2 and not exists (select 1 from public.consents where user_id = auth.uid() and kind = 'other_clubs') then
    if not coalesce(p_agree, false) then raise exception '다른 클럽에 보이려면 먼저 따로 동의해 주세요.' using errcode = 'P0002'; end if;
    insert into public.consents (user_id, kind, version) values (auth.uid(), 'other_clubs', '2026-12-28');
  end if;
  insert into public.privacy_settings (person_id, item, scope) values (app.me(), p_item, p_scope)
  on conflict (person_id, item) do update set scope = excluded.scope, updated_at = now();
end $$;

create function public.set_officer_visible(p_position uuid, p_show boolean) returns void language sql security definer set search_path = '' as
$$ update public.positions set show_linked = p_show where id = p_position and person_id = app.me() $$;

create function public.set_my_photo(p_path text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if app.me() is null then raise exception '로그인이 필요합니다.'; end if;
  if p_path is not null and p_path !~ ('^' || app.me()::text || '/[a-z0-9-]+\.webp$') then raise exception '사진을 저장하지 못했습니다.'; end if;
  insert into app.photo_trash (path) select photo_path from public.people where id = app.me() and photo_path is not null and photo_path is distinct from p_path on conflict do nothing;
  update public.people set photo_path = p_path, updated_at = now() where id = app.me();
end $$;

-- 가입 ----------------------------------------------------------------
create function app.hash(p text) returns text language sql immutable set search_path = '' as
$$ select encode(sha256(convert_to(p, 'UTF8')), 'hex') $$;
create function app.invite_club(p_token text) returns uuid language sql stable security definer set search_path = '' as
$$ select club_id from public.invitations where token_hash = app.hash(p_token) and revoked_at is null and expires_at > now() $$;

create function public.invite_info(p_token text) returns text language sql stable security definer set search_path = '' as
$$ select name from public.clubs where id = app.invite_club(p_token) $$;

-- 명단의 사람(p_target)과 로그인 계정을 잇는다. 다른 클럽에서 이미 쓰던 사람이면 소속만 옮겨 붙여 기록을 지킨다.
create function app.attach(p_user uuid, p_target uuid, p_club uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare old uuid;
begin
  if exists (select 1 from public.accounts where person_id = p_target) then raise exception '이미 다른 분이 가입한 자리입니다.'; end if;
  select person_id into old from public.accounts where user_id = p_user;
  if old is null then
    insert into public.accounts (user_id, person_id) values (p_user, p_target);
    return p_target;
  end if;
  update public.memberships set person_id = old where person_id = p_target;
  update public.positions set person_id = old where person_id = p_target;
  update public.club_roles set person_id = old where person_id = p_target;
  update public.dues_charges set person_id = old where person_id = p_target;
  update public.event_responses set person_id = old where person_id = p_target;
  update public.private_notes n set person_id = old where person_id = p_target and author_id <> old
    and not exists (select 1 from public.private_notes k where k.author_id = n.author_id and k.person_id = old);
  delete from public.people where id = p_target;
  return old;
end $$;

create function app.verified_phone() returns text language sql stable security definer set search_path = '' as
$$ select app.norm_phone(phone) from auth.users where id = auth.uid() and phone_confirmed_at is not null $$;

create function public.join_club(p_token text, p_name text, p_agree boolean) returns text language plpgsql security definer set search_path = '' as $$
declare c uuid := app.invite_club(p_token); ph text := app.verified_phone(); nm text := replace(btrim(coalesce(p_name, '')), ' ', ''); t uuid; n int;
begin
  if auth.uid() is null or ph is null then raise exception '휴대폰 인증을 먼저 해 주세요.'; end if;
  if c is null then raise exception '초대 링크가 끝났습니다. 총무에게 새 링크를 받아 주세요.'; end if;
  if nm = '' then raise exception '이름을 적어 주세요.'; end if;
  if not coalesce(p_agree, false) then raise exception '개인정보 안내에 동의해 주세요.'; end if;
  if app.in_club(c) then return 'joined'; end if;
  insert into public.consents (user_id, kind, version) values (auth.uid(), 'privacy', '2026-12-28');
  select count(*), min(p.id::text)::uuid into n, t from public.people p join public.memberships m on m.person_id = p.id and m.club_id = c and m.status <> 'withdrawn'
    where p.phone = ph and replace(p.name, ' ', '') = nm and not exists (select 1 from public.accounts a where a.person_id = p.id);
  if n = 1 then
    perform app.attach(auth.uid(), t, c);
    update public.signup_requests set status = 'approved', decided_at = now() where user_id = auth.uid() and club_id = c and status = 'pending';
    return 'joined';
  end if;
  insert into public.signup_requests (club_id, user_id, name, phone) values (c, auth.uid(), left(btrim(p_name), 50), ph)
  on conflict (club_id, user_id) where status = 'pending' do update set name = excluded.name;
  return 'pending';
end $$;
