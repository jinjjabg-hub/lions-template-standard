-- 누가 무엇을 볼 수 있나. 모든 판단은 app.visible() 한 곳에서 한다.

create function app.me() returns uuid language sql stable security definer set search_path = '' as
$$ select person_id from public.accounts where user_id = auth.uid() $$;

create function app.in_club(p_club uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships where club_id = p_club and person_id = app.me() and status <> 'withdrawn')
$$;

create function app.has_role(p_club uuid, p_roles text[]) returns boolean language sql stable security definer set search_path = '' as $$
  select app.in_club(p_club) and exists (
    select 1 from public.club_roles where club_id = p_club and person_id = app.me() and role = any (p_roles) and revoked_at is null)
$$;

create function app.require_role(p_club uuid, p_roles text[]) returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(app.has_role(p_club, p_roles), false) then raise exception '이 일을 할 권한이 없습니다.' using errcode = '42501'; end if;
end $$;

create function app.linked(p_a uuid, p_b uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.club_links where status = 'connected' and least(from_club, to_club) = least(p_a, p_b) and greatest(from_club, to_club) = greatest(p_a, p_b))
$$;
create function app.linked_to_me(p_club uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m where m.person_id = app.me() and m.status <> 'withdrawn' and app.linked(m.club_id, p_club))
$$;

create function app.current_term() returns uuid language plpgsql security definer set search_path = '' as $$
declare d date := app.today(); s date; r uuid;
begin
  s := make_date(extract(year from d)::int - case when extract(month from d) < 7 then 1 else 0 end, 7, 1);
  select id into r from public.terms where starts_on = s;
  if r is null then
    insert into public.terms (starts_on) values (s) on conflict (starts_on) do nothing;
    select id into r from public.terms where starts_on = s;
  end if;
  return r;
end $$;
create function app.term_label(p uuid) returns text language sql stable security definer set search_path = '' as
$$ select extract(year from starts_on) || '-' || extract(year from ends_on) from public.terms where id = p $$;

create function app.log(p_club uuid, p_action text, p_target uuid default null, p_detail text default null) returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_logs (club_id, actor_id, actor_name, action, target_person, detail)
  values (p_club, app.me(), (select name from public.people where id = app.me()), p_action, p_target, p_detail)
$$;

-- 지금 로그인한 사람이 볼 수 있는 사람과, 그 사람마다 볼 수 있는 항목
--   self     본인
--   club     같은 클럽. 가입 전이면 이름과 직책만, 종이 동의서가 있으면 번호까지
--   linked   직접 연결된 클럽. (1) 연결 중 (2) 그 클럽이 보여주기로 함 (3) 본인이 공개함
--   district 같은 지구. 위와 같은 규칙 (4단계에서 화면을 연다)
create function app.visible(p_person uuid default null, p_rels text[] default array['self', 'club', 'linked', 'district'])
returns table (person_id uuid, club_id uuid, rel text, joined boolean, items text[])
language sql stable security definer set search_path = '' as $$
  with me as (select app.me() as id),
  mine as (select m.club_id from public.memberships m, me where m.person_id = me.id and m.status <> 'withdrawn'),
  my_districts as (
    select distinct r.district_id from mine join public.clubs c on c.id = mine.club_id
    join public.zones z on z.id = c.zone_id join public.regions r on r.id = z.region_id),
  cand as (
    select m.person_id, m.club_id, case when m.person_id = me.id then 'self' else 'club' end as rel,
           null::uuid as link_id, null::uuid as district_id, m.paper_consent_on
    from public.memberships m join mine on mine.club_id = m.club_id cross join me
    where m.status <> 'withdrawn' and (p_person is null or m.person_id = p_person)
    union all
    select m.person_id, m.club_id, 'linked', l.id, null, null
    from public.club_links l
    join mine on mine.club_id in (l.from_club, l.to_club)
    join public.memberships m on m.club_id = case when mine.club_id = l.from_club then l.to_club else l.from_club end and m.status <> 'withdrawn'
    where l.status = 'connected' and 'linked' = any (p_rels) and (p_person is null or m.person_id = p_person)
      and m.club_id not in (select club_id from mine)
    union all
    select m.person_id, m.club_id, 'district', null, r.district_id, null
    from my_districts d
    join public.regions r on r.district_id = d.district_id
    join public.zones z on z.region_id = r.id join public.clubs c on c.zone_id = z.id
    join public.memberships m on m.club_id = c.id and m.status <> 'withdrawn'
    where 'district' = any (p_rels) and (p_person is null or m.person_id = p_person)
      and c.id not in (select club_id from mine)
  ),
  open_items as (
    select c.person_id, c.club_id, c.rel, (a.person_id is not null) as joined, i.item, i.sort
    from cand c
    left join public.accounts a on a.person_id = c.person_id
    cross join app.items i
    left join public.privacy_settings s on s.person_id = c.person_id and s.item = i.item
    where c.rel = any (p_rels) and case c.rel
      when 'self' then true
      when 'club' then case when a.person_id is not null then app.rank(coalesce(s.scope, i.default_scope)) >= 1
                            else i.item = 'name' or (i.item = 'phone' and c.paper_consent_on is not null) end
      when 'linked' then a.person_id is not null and app.rank(coalesce(s.scope, i.default_scope)) >= 2
        and exists (select 1 from public.club_link_shares h where h.club_id = c.club_id and h.link_id = c.link_id and h.item = i.item)
      when 'district' then a.person_id is not null and app.rank(coalesce(s.scope, i.default_scope)) >= 3
        and exists (select 1 from public.club_link_shares h where h.club_id = c.club_id and h.district_id = c.district_id and h.item = i.item)
    end
  )
  select o.person_id, o.club_id, o.rel, o.joined, array_agg(distinct o.item)
  from open_items o group by 1, 2, 3, 4
  having bool_or(o.item = 'name')
$$;

create function app.can_see(p_person uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from app.visible(p_person)) $$;

-- 표에서 바로 읽어도 되는 것들의 잠금 규칙 --------------------------------------
grant select, insert, update, delete on public.private_notes to authenticated;
create policy notes_own on public.private_notes for all to authenticated
  using (author_id = (select app.me()) and app.can_see(person_id))
  with check (author_id = (select app.me()) and app.can_see(person_id));

grant select, insert, update, delete on public.club_documents to authenticated;
create policy docs_read on public.club_documents for select to authenticated using (app.in_club(club_id));
create policy docs_write on public.club_documents for all to authenticated
  using (app.has_role(club_id, array['president', 'secretary'])) with check (app.has_role(club_id, array['president', 'secretary']));

-- 회비: 본인과 회장, 총무, 재무만
grant select on public.dues_charges, public.dues_payments to authenticated;
create policy dues_read on public.dues_charges for select to authenticated
  using (person_id = (select app.me()) or app.has_role(club_id, array['president', 'secretary', 'treasurer']));
create policy pay_read on public.dues_payments for select to authenticated
  using (exists (select 1 from public.dues_charges c where c.id = charge_id));  -- 청구를 볼 수 있을 때만 (위 규칙이 다시 적용된다)

grant select on public.events, public.event_clubs, public.event_responses, public.notices to authenticated;
create function app.event_open(p_event uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.events e where e.id = p_event and (app.in_club(e.club_id) or exists (
    select 1 from public.event_clubs c where c.event_id = e.id and app.in_club(c.club_id) and app.linked(c.club_id, e.club_id))))
$$;
create policy events_read on public.events for select to authenticated using (app.event_open(id));
create policy event_clubs_read on public.event_clubs for select to authenticated using (app.event_open(event_id));
create policy responses_read on public.event_responses for select to authenticated
  using (person_id = (select app.me()) or app.has_role(club_id, array['president', 'secretary']));
create policy notices_read on public.notices for select to authenticated
  using (app.in_club(club_id) or (audience = 'linked' and app.linked_to_me(club_id)));

-- 관리자가 아무도 없는 상태를 막는다 --------------------------------------------
create function app.guard_admin() returns trigger language plpgsql security definer set search_path = '' as $$
declare c uuid; clubs uuid[];
begin
  if tg_table_name = 'accounts' then
    select array_agg(club_id) into clubs from public.club_roles where person_id = old.person_id and revoked_at is null and role in ('president', 'secretary');
  elsif tg_table_name = 'club_roles' then
    if old.revoked_at is null and old.role <> 'treasurer' then clubs := array[old.club_id]; end if;
  elsif exists (select 1 from public.club_roles where club_id = old.club_id and person_id = old.person_id and role <> 'treasurer') then
    clubs := array[old.club_id];  -- 관리자였던 사람의 소속이 바뀔 때만 살핀다
  end if;
  foreach c in array coalesce(clubs, '{}') loop
    if exists (select 1 from public.memberships m join public.accounts a on a.person_id = m.person_id where m.club_id = c and m.status <> 'withdrawn')
       and not exists (
         select 1 from public.club_roles r join public.accounts a on a.person_id = r.person_id
         join public.memberships m on m.person_id = r.person_id and m.club_id = r.club_id and m.status <> 'withdrawn'
         where r.club_id = c and r.role in ('president', 'secretary') and r.revoked_at is null) then
      raise exception '회장이나 총무 권한을 가진 사람이 한 명은 남아야 합니다. 먼저 다른 분에게 권한을 주세요.';
    end if;
  end loop;
  return null;
end $$;
create constraint trigger guard_admin after update or delete on public.club_roles deferrable initially deferred for each row execute function app.guard_admin();
create constraint trigger guard_admin after update or delete on public.memberships deferrable initially deferred for each row execute function app.guard_admin();
create constraint trigger guard_admin after delete on public.accounts deferrable initially deferred for each row execute function app.guard_admin();
