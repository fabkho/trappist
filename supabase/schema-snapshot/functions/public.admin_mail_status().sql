CREATE OR REPLACE FUNCTION public.admin_mail_status()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  perform public.require_admin();
  return (select jsonb_build_object(
                   'fallback_today', count(*) filter (where l.action = 'mail_fallback'),
                   'failed_today', count(*) filter (where l.action = 'mail_failed'))
            from public.admin_log l
           where l.action in ('mail_fallback', 'mail_failed')
             and l.at >= date_trunc('day', now() at time zone 'Europe/Berlin') at time zone 'Europe/Berlin');
end;
$function$
;
