CREATE OR REPLACE FUNCTION public.admin_weekend_attendees(p_id uuid)
 RETURNS TABLE(member_id uuid, name text, avatar_path text, updated_at timestamp with time zone, city text, completed boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  perform public.require_admin();
  if not exists (select 1 from public.weekends where id = p_id) then
    raise exception 'admin_weekend_unavailable' using errcode = 'no_data_found';
  end if;
  return query
    select p.id, p.name, p.avatar_path, p.updated_at, p.city, p.completed_at is not null
      from public.profile_weekends pw
      join public.profiles p on p.id = pw.profile_id
     where pw.weekend_id = p_id
       and not public.is_banned(p.id)
     order by p.name nulls last, p.id;
end;
$function$
;
