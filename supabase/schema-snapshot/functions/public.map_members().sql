CREATE OR REPLACE FUNCTION public.map_members()
 RETURNS TABLE(id uuid, name text, age integer, city text, lat double precision, lng double precision, city2 text, lat2 double precision, lng2 double precision, avatar_path text, updated_at timestamp with time zone, weekend_ids uuid[], is_me boolean, is_host boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select p.id, p.name, public.age_from(p.birth_date), p.city, p.lat, p.lng,
         p.city2, p.lat2, p.lng2,
         p.avatar_path, p.updated_at,
         coalesce((select array_agg(pw.weekend_id order by pw.weekend_id)
                     from public.profile_weekends pw
                    where pw.profile_id = p.id), '{}'::uuid[]),
         p.id = auth.uid(),
         coalesce((select a.is_host from public.accounts a where a.id = p.id), false)
    from public.profiles p
   where public.member_visible(p.id)
   order by p.name, p.id;
$function$
;
