CREATE OR REPLACE FUNCTION public.admin_members(p_search text DEFAULT NULL::text, p_filter text DEFAULT 'all'::text)
 RETURNS TABLE(id uuid, name text, email text, avatar_path text, updated_at timestamp with time zone, city text, role text, is_host boolean, completed boolean, banned boolean, joined_at timestamp with time zone, hidden boolean, connection_count integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_filter text := coalesce(p_filter, 'all');
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
begin
  perform public.require_admin();
  if v_filter not in ('all', 'incomplete', 'admin', 'banned', 'alone', 'single') then
    raise exception 'admin_filter_invalid' using errcode = 'check_violation';
  end if;

  return query
    select m.id, m.name, m.email, m.avatar_path, m.updated_at, m.city, m.role, m.is_host, m.completed,
           m.banned, m.joined_at, m.hidden, m.connection_count
      from (
        select a.id, p.name, u.email::text as email, p.avatar_path, p.updated_at, p.city, a.role::text as role,
               a.is_host, p.completed_at is not null as completed, a.banned_at is not null as banned,
               a.created_at as joined_at, a.hidden,
               (select count(*)::int from public.admin_connection_pairs() cp where cp.member_id = a.id) as connection_count
          from public.accounts a
          join auth.users u on u.id = a.id
          left join public.profiles p on p.id = a.id
         where (v_search is null
                or p.name ilike '%' || v_search || '%'
                or u.email ilike '%' || v_search || '%'
                or p.city ilike '%' || v_search || '%')
           and case v_filter
                 when 'all' then a.banned_at is null
                 -- Members still in the wizard; an admin who never fills in a
                 -- profile (the owner's account) is not one of them.
                 when 'incomplete' then a.banned_at is null and p.completed_at is null and a.role = 'member'
                 when 'admin' then a.banned_at is null and a.role = 'admin'
                 when 'banned' then a.banned_at is not null
                 else a.banned_at is null and p.completed_at is not null
               end
      ) m
     where case v_filter
             when 'alone' then m.connection_count = 0
             when 'single' then m.connection_count = 1
             else true
           end
     order by m.name nulls last, m.email, m.id;
end;
$function$
;
