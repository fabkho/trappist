CREATE OR REPLACE FUNCTION public.admin_invites()
 RETURNS TABLE(id uuid, code text, label text, max_uses integer, uses integer, remaining integer, expires_at timestamp with time zone, weekend_id uuid, weekend_title text, revoked_at timestamp with time zone, state text, created_at timestamp with time zone, created_by uuid, created_by_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  perform public.require_admin();
  return query
    select c.id, c.code::text, c.label, c.max_uses, c.uses, greatest(c.max_uses - c.uses, 0),
           c.expires_at, c.weekend_id, public.weekend_name(w.title, w.volume), c.revoked_at, public.invite_state(c),
           c.created_at, c.created_by, public.account_label(c.created_by)
      from public.invite_codes c
      left join public.weekends w on w.id = c.weekend_id
     order by (public.invite_state(c) = 'active') desc, c.created_at desc, c.code;
end;
$function$
;
