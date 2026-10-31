CREATE OR REPLACE FUNCTION public.admin_profile_options()
 RETURNS TABLE(id uuid, kind text, key text, label text, "position" integer, retired_at timestamp with time zone, members integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  perform public.require_admin();
  return query
    select o.id, o.kind, o.key, o.label, o.position, o.retired_at, public.profile_option_members(o.kind, o.key)
      from public.profile_options o
     order by o.kind, o.retired_at is not null, o.position, o.label;
end;
$function$
;
