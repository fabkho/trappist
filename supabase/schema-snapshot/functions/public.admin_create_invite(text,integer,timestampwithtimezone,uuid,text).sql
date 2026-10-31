CREATE OR REPLACE FUNCTION public.admin_create_invite(p_label text, p_max_uses integer, p_expires_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_weekend_id uuid DEFAULT NULL::uuid, p_code text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, code text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := public.require_admin();
  v_label text := nullif(btrim(coalesce(p_label, '')), '');
  v_code text := upper(nullif(btrim(coalesce(p_code, '')), ''));
  v_weekend public.weekends;
  v_base text;
  v_n integer := 1;
  v_id uuid;
begin
  if v_label is not null and char_length(v_label) > 80 then
    raise exception 'admin_invite_label_too_long' using errcode = 'check_violation';
  end if;
  if p_max_uses is null or p_max_uses not between 1 and 1000 then
    raise exception 'admin_invite_max_uses_invalid' using errcode = 'check_violation';
  end if;
  if p_expires_at is not null and p_expires_at <= now() then
    raise exception 'admin_invite_expiry_past' using errcode = 'check_violation';
  end if;
  if p_weekend_id is not null then
    select * into v_weekend from public.weekends w where w.id = p_weekend_id;
    if not found then
      raise exception 'admin_weekend_unavailable' using errcode = 'no_data_found';
    end if;
  end if;

  if v_code is not null then
    if v_code !~ '^[A-Z0-9][A-Z0-9-]{2,30}[A-Z0-9]$' then
      raise exception 'admin_invite_code_invalid' using errcode = 'check_violation';
    end if;
    if exists (select 1 from public.invite_codes c where c.code = v_code::citext) then
      raise exception 'admin_invite_code_taken' using errcode = 'unique_violation';
    end if;
  else
    -- A weekend's code comes from its name: VOLUME1, else from its title (WEEKENDLONDON);
    -- a taken one gets a -2. Without a weekend, as before: from the label and the year.
    if v_weekend.id is not null then
      v_base := public.weekend_code_base(v_weekend.title, v_weekend.volume);
    else
      v_base := public.invite_code_suggestion(v_label, extract(year from now() at time zone 'Europe/Berlin')::integer);
    end if;
    v_code := v_base;
    while exists (select 1 from public.invite_codes c where c.code = v_code::citext) loop
      v_n := v_n + 1;
      v_code := v_base || '-' || v_n;
    end loop;
  end if;

  insert into public.invite_codes (code, label, max_uses, expires_at, weekend_id, created_by)
  values (v_code, coalesce(v_label, public.weekend_name(v_weekend.title, v_weekend.volume)),
          p_max_uses, p_expires_at, p_weekend_id, v_uid)
  returning invite_codes.id into v_id;

  perform public.admin_log_write('invite_created', v_id, v_code,
    jsonb_build_object('max_uses', p_max_uses, 'expires_at', p_expires_at, 'weekend_id', p_weekend_id));

  id := v_id;
  code := v_code;
  return next;
end;
$function$
;
