CREATE OR REPLACE FUNCTION public.admin_log_write(p_action text, p_target_id uuid, p_target_label text, p_detail jsonb DEFAULT '{}'::jsonb)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  insert into public.admin_log (actor_id, actor_label, action, target_id, target_label, detail)
  values (auth.uid(), public.account_label(auth.uid()), p_action, p_target_id, p_target_label,
          coalesce(p_detail, '{}'::jsonb));
$function$
;
