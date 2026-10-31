CREATE OR REPLACE FUNCTION public.mail_trouble_report(p_kind text, p_attempts jsonb, p_account uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_attempts jsonb;
  v_account uuid;
  v_push text;
  v_admin uuid;
begin
  if p_kind not in ('mail_fallback', 'mail_failed') then
    raise exception 'mail_trouble_kind' using errcode = 'invalid_parameter_value';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
                    'provider', a.value ->> 'provider',
                    'status', case when a.value ->> 'status' ~ '^[1-5][0-9]{2}$' then (a.value ->> 'status')::integer end,
                    'reason', a.value ->> 'reason')
                  order by a.ordinality), '[]'::jsonb)
    into v_attempts
    from jsonb_array_elements(case when jsonb_typeof(p_attempts) = 'array' then p_attempts else '[]'::jsonb end)
         with ordinality as a(value, ordinality)
   where a.value ->> 'provider' in ('resend', 'brevo')
     and coalesce(a.value ->> 'reason', '') ~ '^[a-z0-9_]{1,60}$';

  select ac.id into v_account from public.accounts ac where ac.id = p_account;

  insert into public.admin_log (actor_id, actor_label, action, target_id, target_label, detail)
  values (null, null, p_kind, v_account, null, jsonb_build_object('attempts', v_attempts));

  -- The push: Resend's day is over (its first answer), Brevo took over for another reason, or nobody could send.
  v_push := case
              when p_kind = 'mail_failed' then 'orga_mail_failed'
              when exists (select 1 from jsonb_array_elements(v_attempts) x
                            where x ->> 'provider' = 'resend' and x ->> 'reason' = 'daily_quota_exceeded')
                then 'orga_mail_cap'
              else 'orga_mail_fallback'
            end;

  -- At most one per kind and hour, whoever asks first (two reports at once take turns).
  perform pg_advisory_xact_lock(hashtext('mail_trouble_report'));
  if exists (select 1 from public.push_events e
              where e.kind = v_push and e.created_at > now() - interval '1 hour') then
    return;
  end if;
  for v_admin in select ac.id from public.accounts ac where ac.role = 'admin' and ac.banned_at is null loop
    perform public.push_enqueue(v_admin, v_push, null, null);
  end loop;
end;
$function$
;
