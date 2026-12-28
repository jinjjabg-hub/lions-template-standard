-- 회장과 총무가 쓰는 창구. 함수마다 첫 줄에서 권한을 확인한다.

create function app.title_grp(p text) returns text language sql immutable set search_path = '' as $$
  select case when p ~ '(위원장|위원)$' then 'committee' when p = '감사' then 'audit' when p in ('이사', '고문') then 'board'
    when p in ('회장', '직전회장', '제1부회장', '제2부회장', '제3부회장', '총무', '재무', '라이온테마', '테일튀스터', '부총무', '부재무') then 'exec' else 'other' end
$$;
create function app.title_sort(p text) returns int language sql immutable set search_path = '' as $$
  select coalesce(array_position(array['회장', '직전회장', '제1부회장', '제2부회장', '제3부회장', '총무', '재무', '라이온테마', '테일튀스터', '부총무', '부재무', '감사', '이사', '고문', '위원장', '위원'], p), 90)
$$;

create function app.member_or_fail(p_club uuid, p_person uuid) returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.memberships where club_id = p_club and person_id = p_person and status <> 'withdrawn') then
    raise exception '우리 클럽 회원이 아닙니다.' using errcode = '42501'; end if;
end $$;

create function public.admin_roster(p_club uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_role(p_club, array['president', 'secretary']);
  return coalesce((select jsonb_agg(jsonb_build_object('person_id', p.id, 'name', p.name, 'phone', p.phone, 'status', m.status, 'member_type', m.member_type,
      'account', a.person_id is not null, 'paper_consent_on', m.paper_consent_on, 'title', app.titles(p.id, p_club),
      'roles', coalesce((select jsonb_agg(r.role) from public.club_roles r where r.club_id = p_club and r.person_id = p.id and r.revoked_at is null), '[]')) order by p.name)
    from public.memberships m join public.people p on p.id = m.person_id left join public.accounts a on a.person_id = p.id
    where m.club_id = p_club and m.status <> 'withdrawn'), '[]');
end $$;

-- 주소, 태어난 해처럼 비공개일 수 있는 값까지 여는 창구. 열 때마다 기록되고 본인이 볼 수 있다.
create function public.admin_open_member(p_club uuid, p_person uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role(p_club, array['president', 'secretary']);
  perform app.member_or_fail(p_club, p_person);
  perform app.log(p_club, 'view_private', p_person);
  return (select to_jsonb(p) - 'choseong' - 'photo_path' - 'created_at' - 'updated_at' || jsonb_build_object('status', m.status, 'member_type', m.member_type,
      'joined_on', m.joined_on, 'sponsor_name', m.sponsor_name, 'paper_consent_on', m.paper_consent_on, 'account', exists (select 1 from public.accounts where person_id = p.id))
    from public.people p join public.memberships m on m.person_id = p.id and m.club_id = p_club and m.status <> 'withdrawn' where p.id = p_person);
end $$;

create function public.admin_save_member(p_club uuid, p_person uuid, d jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare pid uuid := p_person; ph text; nm text := app.txt(d, 'name');
begin
  perform app.require_role(p_club, array['president', 'secretary']);
  if pid is not null then perform app.member_or_fail(p_club, pid); end if;
  if d ? 'name' and nm is null or pid is null and nm is null then raise exception '이름을 적어 주세요.'; end if;
  ph := app.norm_phone(d ->> 'phone');
  if app.txt(d, 'phone') is not null and ph is null then raise exception '휴대폰 번호를 다시 확인해 주세요.'; end if;
  if ph is not null and exists (select 1 from public.memberships m join public.people p on p.id = m.person_id
      where m.club_id = p_club and m.status <> 'withdrawn' and p.phone = ph and p.id is distinct from pid) then
    raise exception '같은 번호를 쓰는 회원이 이미 있습니다.'; end if;
  if pid is null then
    insert into public.people (name, phone) values (nm, ph) returning id into pid;
    insert into public.memberships (person_id, club_id) values (pid, p_club);
    perform app.log(p_club, 'add_member', pid);
  else
    update public.people set name = coalesce(nm, name), phone = case when d ? 'phone' then ph else phone end where id = pid;
    if nm is not null then update public.positions set person_name = nm where person_id = pid; end if;
    perform app.log(p_club, 'edit_member', pid);
  end if;
  perform app.apply_profile(pid, d);
  update public.memberships set
    member_type = coalesce(app.txt(d, 'member_type'), member_type),
    status = coalesce(app.txt(d, 'status'), status),
    joined_on = case when d ? 'joined_on' then app.txt(d, 'joined_on')::date else joined_on end,
    sponsor_name = case when d ? 'sponsor_name' then app.txt(d, 'sponsor_name') else sponsor_name end,
    paper_consent_on = case when d ? 'paper_consent_on' then app.txt(d, 'paper_consent_on')::date else paper_consent_on end
  where person_id = pid and club_id = p_club and status <> 'withdrawn' and coalesce(app.txt(d, 'status'), 'active') in ('active', 'leave');
  return pid;
end $$;

create function public.withdraw_member(p_club uuid, p_person uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role(p_club, array['president', 'secretary']);
  perform app.member_or_fail(p_club, p_person);
  update public.club_roles set revoked_at = now() where club_id = p_club and person_id = p_person and revoked_at is null;
  update public.memberships set status = 'withdrawn', withdrawn_at = now() where club_id = p_club and person_id = p_person and status <> 'withdrawn';
  perform app.log(p_club, 'withdraw', p_person);
end $$;

create function public.list_withdrawn(p_club uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_role(p_club, array['president', 'secretary']);
  return coalesce((select jsonb_agg(jsonb_build_object('person_id', p.id, 'name', p.name, 'withdrawn_at', m.withdrawn_at) order by m.withdrawn_at desc)
    from public.memberships m join public.people p on p.id = m.person_id where m.club_id = p_club and m.status = 'withdrawn'
      and not exists (select 1 from public.memberships k where k.person_id = p.id and k.club_id = p_club and k.status <> 'withdrawn')), '[]');
end $$;

create function public.restore_member(p_club uuid, p_person uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role(p_club, array['president', 'secretary']);
  update public.memberships set status = 'active', withdrawn_at = null where id = (select id from public.memberships
    where club_id = p_club and person_id = p_person and status = 'withdrawn' order by withdrawn_at desc limit 1);
  if not found then raise exception '되돌릴 회원이 없습니다.'; end if;
  perform app.log(p_club, 'restore', p_person);
end $$;

-- 완전 삭제. 이름, 직책, 회기만 클럽 연혁(positions.person_name)으로 남는다.
create function app.erase(p_person uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into app.photo_trash (path) select photo_path from public.people where id = p_person and photo_path is not null on conflict do nothing;
  delete from auth.users where id = (select user_id from public.accounts where person_id = p_person);
  delete from public.people where id = p_person;
end $$;
create function app.purge_withdrawn(p_days int default 30) returns int language plpgsql security definer set search_path = '' as $$
declare r uuid; n int := 0;
begin
  for r in select m.person_id from public.memberships m group by 1
    having bool_and(m.status = 'withdrawn') and max(m.withdrawn_at) <= now() - make_interval(days => p_days) loop
    perform app.erase(r); n := n + 1;
  end loop;
  delete from public.audit_logs where at < now() - interval '2 years';
  return n;
end $$;
create function public.erase_now(p_club uuid, p_person uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role(p_club, array['president', 'secretary']);
  if not exists (select 1 from public.memberships where person_id = p_person and club_id = p_club and status = 'withdrawn') then raise exception '퇴회 처리한 회원만 지울 수 있습니다.'; end if;
  if exists (select 1 from public.memberships where person_id = p_person and status <> 'withdrawn') then raise exception '다른 클럽에서 활동 중인 회원이라 지울 수 없습니다.'; end if;
  perform app.log(p_club, 'erase', null, '본인 요청');
  perform app.erase(p_person);
end $$;

-- 번호가 바뀐 회원이 새 번호로 다시 가입할 수 있게 로그인만 끊는다
create function public.unlink_account(p_club uuid, p_person uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role(p_club, array['president', 'secretary']);
  perform app.member_or_fail(p_club, p_person);
  if p_person = app.me() then raise exception '내 로그인은 다른 관리자가 끊어 주어야 합니다.'; end if;
  if (select count(*) from public.memberships where person_id = p_person and status <> 'withdrawn') > 1 then raise exception '다른 클럽에도 속한 회원이라 끊을 수 없습니다.'; end if;
  if exists (select 1 from public.club_roles where person_id = p_person and role = 'president' and revoked_at is null) and not app.has_role(p_club, array['president']) then
    raise exception '회장의 로그인은 회장만 끊을 수 있습니다.'; end if;
  delete from public.private_notes where author_id = p_person;  -- 다른 사람이 이어받아 메모를 보는 일이 없게
  delete from public.accounts where person_id = p_person;
  perform app.log(p_club, 'unlink_account', p_person);
end $$;

-- 초대와 승인 -------------------------------------------------------------
create function public.create_invite(p_club uuid, p_days int default 7) returns text language plpgsql security definer set search_path = '' as $$
declare t text := replace(gen_random_uuid()::text, '-', '');
begin
  perform app.require_role(p_club, array['president', 'secretary']);
  update public.invitations set revoked_at = now() where club_id = p_club and revoked_at is null;
  insert into public.invitations (club_id, token_hash, expires_at, created_by) values (p_club, app.hash(t), now() + make_interval(days => least(greatest(p_days, 1), 30)), app.me());
  perform app.log(p_club, 'create_invite');
  return t;
end $$;
create function public.revoke_invites(p_club uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role(p_club, array['president', 'secretary']);
  update public.invitations set revoked_at = now() where club_id = p_club and revoked_at is null;
  perform app.log(p_club, 'revoke_invites');
end $$;
create function public.invite_status(p_club uuid) returns timestamptz language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_role(p_club, array['president', 'secretary']);
  return (select max(expires_at) from public.invitations where club_id = p_club and revoked_at is null and expires_at > now());
end $$;
create function public.list_signups(p_club uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_role(p_club, array['president', 'secretary']);
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'phone', phone, 'at', created_at) order by created_at)
    from public.signup_requests where club_id = p_club and status = 'pending'), '[]');
end $$;
-- p_person: 명단에 있는 사람과 잇기. 비우면 새 회원으로 더한다.
create function public.decide_signup(p_request uuid, p_approve boolean, p_person uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare s public.signup_requests; t uuid := p_person;
begin
  select * into s from public.signup_requests where id = p_request and status = 'pending' for update;
  if not found then raise exception '이미 처리한 신청입니다.'; end if;
  perform app.require_role(s.club_id, array['president', 'secretary']);
  if p_approve then
    if t is null then
      insert into public.people (name, phone) values (s.name, s.phone) returning id into t;
      insert into public.memberships (person_id, club_id, joined_on) values (t, s.club_id, app.today());
    else
      perform app.member_or_fail(s.club_id, t);
      update public.people set phone = s.phone where id = t and not exists (select 1 from public.accounts where person_id = t);
    end if;
    t := app.attach(s.user_id, t, s.club_id);
  end if;
  update public.signup_requests set status = case when p_approve then 'approved' else 'rejected' end, decided_at = now(), decided_by = app.me() where id = s.id;
  perform app.log(s.club_id, case when p_approve then 'approve_signup' else 'reject_signup' end, t);
end $$;

-- 임원과 권한 --------------------------------------------------------------
create function public.save_position(p_club uuid, p_term uuid, p_person uuid, p_title text, p_committee text default null) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role(p_club, array['president', 'secretary']);
  perform app.member_or_fail(p_club, p_person);
  if nullif(btrim(p_title), '') is null then raise exception '직책을 골라 주세요.'; end if;
  insert into public.positions (term_id, person_id, person_name, club_id, grp, title, committee, sort)
  values (p_term, p_person, (select name from public.people where id = p_person), p_club, app.title_grp(btrim(p_title)), left(btrim(p_title), 50), nullif(left(btrim(p_committee), 50), ''), app.title_sort(btrim(p_title)));
  perform app.log(p_club, 'add_position', p_person, btrim(p_title));
end $$;
create function public.remove_position(p_position uuid) returns void language plpgsql security definer set search_path = '' as $$
declare o public.positions;
begin
  select * into o from public.positions where id = p_position;
  perform app.require_role(o.club_id, array['president', 'secretary']);
  delete from public.positions where id = p_position;
  perform app.log(o.club_id, 'remove_position', o.person_id, o.title);
end $$;
create function public.set_role(p_club uuid, p_person uuid, p_role text, p_on boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role(p_club, array['president']);
  perform app.member_or_fail(p_club, p_person);
  if p_on then
    if not exists (select 1 from public.accounts where person_id = p_person) then raise exception '앱에 가입한 회원에게만 권한을 줄 수 있습니다.'; end if;
    insert into public.club_roles (club_id, person_id, role) values (p_club, p_person, p_role) on conflict do nothing;
  else
    update public.club_roles set revoked_at = now() where club_id = p_club and person_id = p_person and role = p_role and revoked_at is null;
  end if;
  perform app.log(p_club, case when p_on then 'grant_role' else 'revoke_role' end, p_person, p_role);
end $$;

-- 명단 올리기, 내려받기 ------------------------------------------------------
create function public.import_members(p_club uuid, p_rows jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb; ph text; pid uuid; added int := 0; skipped int := 0; t text; cur uuid;
begin
  perform app.require_role(p_club, array['president', 'secretary']);
  if jsonb_array_length(p_rows) > 1000 then raise exception '한 번에 1,000명까지 올릴 수 있습니다.'; end if;
  cur := app.current_term();
  for r in select * from jsonb_array_elements(p_rows) loop
    ph := app.norm_phone(r ->> 'phone');
    if app.txt(r, 'name') is null or (app.txt(r, 'phone') is not null and ph is null)
       or exists (select 1 from public.memberships m join public.people p on p.id = m.person_id where m.club_id = p_club and m.status <> 'withdrawn'
         and ((ph is not null and p.phone = ph) or (ph is null and p.phone is null and p.name = app.txt(r, 'name')))) then
      skipped := skipped + 1; continue;
    end if;
    insert into public.people (name, phone) values (app.txt(r, 'name'), ph) returning id into pid;
    perform app.apply_profile(pid, r);
    insert into public.memberships (person_id, club_id, joined_on, member_type, sponsor_name, paper_consent_on)
    values (pid, p_club, app.txt(r, 'joined_on')::date, coalesce(app.txt(r, 'member_type'), '정회원'), app.txt(r, 'sponsor_name'), app.txt(r, 'paper_consent_on')::date);
    for t in select btrim(x) from regexp_split_to_table(coalesce(r ->> 'titles', ''), ',') x where btrim(x) <> '' loop
      insert into public.positions (term_id, person_id, person_name, club_id, grp, title, committee, sort)
      select cur, pid, app.txt(r, 'name'), p_club, app.title_grp(z.title), z.title, z.committee, app.title_sort(z.title)
      from (select coalesce(substring(t from '(위원장|위원)$'), t) as title, nullif(btrim(substring(t from '^(.+?)\s*(?:위원장|위원)$')), '') as committee) z;
    end loop;
    added := added + 1;
  end loop;
  perform app.log(p_club, 'import_members', null, added || '명');
  return jsonb_build_object('added', added, 'skipped', skipped);
end $$;

-- 내려받는 명단에도 본인이 우리 클럽에 공개한 항목만 담는다 (번호는 관리자가 볼 수 있어 예외)
create function public.export_roster(p_club uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare res jsonb;
begin
  perform app.require_role(p_club, array['president', 'secretary']);
  select coalesce(jsonb_agg(jsonb_build_object('name', p.name, 'phone', p.phone, 'title', app.titles(p.id, p_club), 'member_type', m.member_type, 'joined_on', m.joined_on,
      'company', case when 'business' = any (v.items) then p.company end, 'industry', case when 'business' = any (v.items) then p.industry end,
      'email', case when 'email' = any (v.items) then p.email end) order by p.name), '[]') into res
  from app.visible(null, array['self', 'club']) v join public.people p on p.id = v.person_id
  join public.memberships m on m.person_id = p.id and m.club_id = p_club and m.status <> 'withdrawn' where v.club_id = p_club;
  perform app.log(p_club, 'export_roster', null, jsonb_array_length(res) || '명');
  return res;
end $$;

create function public.save_club_info(p_club uuid, d jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role(p_club, array['president', 'secretary']);
  update public.clubs set
    club_no = app.txt(d, 'club_no'), founded_on = app.txt(d, 'founded_on')::date, office_address = app.txt(d, 'office_address'), office_phone = app.txt(d, 'office_phone'),
    office_fax = app.txt(d, 'office_fax'), office_email = app.txt(d, 'office_email'), meeting_note = app.txt(d, 'meeting_note'), dues_account = app.txt(d, 'dues_account') where id = p_club;
  perform app.log(p_club, 'edit_club');
end $$;

create function public.list_audit(p_club uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_role(p_club, array['president', 'secretary']);
  return coalesce((select jsonb_agg(x) from (select a.at, a.actor_name as who, a.action, p.name as target, a.detail from public.audit_logs a
    left join public.people p on p.id = a.target_person where a.club_id = p_club order by a.at desc limit 100) x), '[]');
end $$;

-- 처음 한 번, 운영자가 DB에서 직접 실행한다. 돌려주는 값이 첫 초대 링크의 뒷부분이다.
create function app.create_club(p_name text, p_admin text, p_phone text) returns text language plpgsql security definer set search_path = '' as $$
declare c uuid; p uuid; t text := replace(gen_random_uuid()::text, '-', '');
begin
  if app.norm_phone(p_phone) is null then raise exception '휴대폰 번호가 올바르지 않습니다.'; end if;
  insert into public.clubs (name) values (p_name) returning id into c;
  insert into public.people (name, phone) values (p_admin, app.norm_phone(p_phone)) returning id into p;
  insert into public.memberships (person_id, club_id) values (p, c);
  insert into public.club_roles (club_id, person_id, role) values (c, p, 'president');
  insert into public.invitations (club_id, token_hash, expires_at) values (c, app.hash(t), now() + interval '7 days');
  perform app.current_term();
  return t;
end $$;

-- 실행 권한: 로그인한 사람에게만 열고, 초대 링크 확인 하나만 로그인 전에도 연다 -----------
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'app') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.nspname = 'public' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
grant execute on function public.invite_info(text) to anon;
-- 잠금 규칙(RLS) 안에서 쓰는 함수만
grant execute on function app.me(), app.in_club(uuid), app.has_role(uuid, text[]), app.linked(uuid, uuid), app.linked_to_me(uuid), app.can_see(uuid), app.event_open(uuid) to authenticated;

-- 매일 새벽 4시(한국), 퇴회 30일이 지난 자료를 지운다
create extension if not exists pg_cron;
select cron.schedule('purge-withdrawn', '0 19 * * *', 'select app.purge_withdrawn(30)');
