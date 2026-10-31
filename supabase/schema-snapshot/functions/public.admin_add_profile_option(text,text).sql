CREATE OR REPLACE FUNCTION public.admin_add_profile_option(p_kind text, p_label text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_label text;
  v_base  text;
  v_key   text;
  v_n     integer := 1;
  v_id    uuid;
begin
  perform public.require_admin();
  if p_kind is null or p_kind not in ('genre', 'drink', 'hobby') then
    raise exception 'option_kind_unknown' using errcode = 'check_violation';
  end if;
  v_label := public.profile_option_label(p_kind, p_label, null);
  -- Two admins adding at once must not race for a key or a position.
  perform pg_advisory_xact_lock(hashtext('profile_options:' || p_kind));
  v_base := public.profile_option_slug(v_label);
  if v_base = 'andere' then
    v_base := 'andere-option';
  end if;
  v_key := v_base;
  -- A key that ever existed (retired too) is never given again.
  while exists (select 1 from public.profile_options o where o.kind = p_kind and o.key = v_key) loop
    v_n := v_n + 1;
    v_key := v_base || '-' || v_n;
  end loop;

  insert into public.profile_options (kind, key, label, position)
  values (p_kind, v_key, v_label,
          coalesce((select max(o.position) from public.profile_options o where o.kind = p_kind), 0) + 1)
  returning id into v_id;

  perform public.admin_log_write('option_added', v_id, v_label, jsonb_build_object('kind', p_kind, 'key', v_key));
  return v_id;
end;
$function$
;
