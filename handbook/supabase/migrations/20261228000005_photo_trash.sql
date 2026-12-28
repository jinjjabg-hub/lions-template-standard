-- 지울 사진 파일 목록. 파일을 지운 뒤에만 목록에서 뺀다. 서버 열쇠로만 부를 수 있다.
create function public.photo_trash_list() returns text[] language sql stable security definer set search_path = '' as
$$ select coalesce(array_agg(path), '{}') from (select path from app.photo_trash order by at limit 100) t $$;
create function public.photo_trash_done(p_paths text[]) returns void language sql security definer set search_path = '' as
$$ delete from app.photo_trash where path = any (p_paths) $$;
revoke all on function public.photo_trash_list(), public.photo_trash_done(text[]) from public, anon, authenticated;
grant execute on function public.photo_trash_list(), public.photo_trash_done(text[]) to service_role;
