CREATE OR REPLACE FUNCTION public.addable_members()
 RETURNS TABLE(id uuid, name text, avatar_path text, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not public.profile_is_complete(v_uid) or public.is_banned(v_uid) then
    raise exception 'group_not_allowed' using errcode = 'check_violation';
  end if;
  if public.profile_hidden(v_uid) and not public.is_admin() then
    raise exception 'group_member_hidden' using errcode = 'check_violation';
  end if;

  return query
  select p.id, p.name, p.avatar_path, p.updated_at
    from public.profiles p
   where p.id <> v_uid
     and public.profile_is_complete(p.id)
     and not public.is_banned(p.id)
     and not public.profile_hidden(p.id)
     and public.visible_between(v_uid, p.id)
     and public.visible_between(p.id, v_uid)
   order by p.name, p.id;
end;
$function$
;
