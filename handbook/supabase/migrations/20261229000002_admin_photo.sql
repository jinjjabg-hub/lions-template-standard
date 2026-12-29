-- 회장과 총무가 회원 사진을 한꺼번에 올린다. 누구에게 보이는지는 그대로 app.visible() 이 정한다.
create function public.photo_targets(p_club uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_role(p_club, array['president', 'secretary']);
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'has', p.photo_path is not null, 'has_spouse', s.photo_path is not null) order by p.name)
    from public.memberships m join public.people p on p.id = m.person_id left join public.spouses s on s.person_id = p.id where m.club_id = p_club and m.status <> 'withdrawn'), '[]');
end $$;

create function public.admin_set_photo(p_club uuid, p_person uuid, p_path text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role(p_club, array['president', 'secretary']);
  perform app.member_or_fail(p_club, p_person);
  if p_path is null or p_path !~ ('^' || p_person::text || '/[a-z0-9-]+\.webp$') then raise exception '사진을 저장하지 못했습니다.'; end if;
  insert into app.photo_trash (path) select photo_path from public.people where id = p_person and photo_path is not null and photo_path <> p_path on conflict do nothing;
  update public.people set photo_path = p_path, updated_at = now() where id = p_person;
  perform app.log(p_club, 'set_photo', p_person);
end $$;

-- 배우자 사진. 배우자는 회원이 아니므로 본인 동의를 받았다고 확인한 때만 넣는다. 연결 클럽에는 어떤 경우에도 보이지 않는다.
create function app.trash_spouse_photo() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.photo_path is not null and (tg_op = 'DELETE' or new.photo_path is distinct from old.photo_path) then
    insert into app.photo_trash (path) values (old.photo_path) on conflict do nothing;
  end if;
  return null;
end $$;
create trigger trash_spouse_photo after delete or update on public.spouses for each row execute function app.trash_spouse_photo();

create function public.spouse_photo_path(p_person uuid) returns text language sql stable security definer set search_path = '' as $$
  select s.photo_path from public.spouses s where s.person_id = p_person and exists (select 1 from app.visible(p_person) v where 'spouse' = any (v.items))
$$;

create function public.admin_set_spouse(p_club uuid, p_person uuid, p_name text, p_path text, p_consented boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role(p_club, array['president', 'secretary']);
  perform app.member_or_fail(p_club, p_person);
  if not coalesce(p_consented, false) then raise exception '배우자 본인의 동의를 받은 뒤에 저장할 수 있습니다.'; end if;
  if nullif(btrim(p_name), '') is null then raise exception '배우자 이름이 없습니다.'; end if;
  if p_path is null or p_path !~ ('^' || p_person::text || '/[a-z0-9-]+\.webp$') then raise exception '사진을 저장하지 못했습니다.'; end if;
  insert into public.spouses (person_id, name, photo_path, consented_on) values (p_person, left(btrim(p_name), 50), p_path, app.today())
  on conflict (person_id) do update set name = excluded.name, photo_path = excluded.photo_path, consented_on = excluded.consented_on;
  perform app.log(p_club, 'set_spouse', p_person);
end $$;

create function public.set_my_spouse_photo(p_path text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_path is not null and p_path !~ ('^' || app.me()::text || '/[a-z0-9-]+\.webp$') then raise exception '사진을 저장하지 못했습니다.'; end if;
  update public.spouses set photo_path = p_path where person_id = app.me();
  if not found then raise exception '배우자 이름을 먼저 저장해 주세요.'; end if;
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'app' and p.proname = 'trash_spouse_photo') or (n.nspname = 'public' and p.proname in ('photo_targets', 'admin_set_photo', 'spouse_photo_path', 'admin_set_spouse', 'set_my_spouse_photo')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.nspname = 'public' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
