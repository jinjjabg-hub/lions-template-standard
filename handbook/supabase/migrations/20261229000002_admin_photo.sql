-- 회장과 총무가 회원 사진을 한꺼번에 올린다. 누구에게 보이는지는 그대로 app.visible() 이 정한다.
create function public.photo_targets(p_club uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_role(p_club, array['president', 'secretary']);
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'has', p.photo_path is not null) order by p.name)
    from public.memberships m join public.people p on p.id = m.person_id where m.club_id = p_club and m.status <> 'withdrawn'), '[]');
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

revoke all on function public.photo_targets(uuid), public.admin_set_photo(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.photo_targets(uuid), public.admin_set_photo(uuid, uuid, text) to authenticated;
