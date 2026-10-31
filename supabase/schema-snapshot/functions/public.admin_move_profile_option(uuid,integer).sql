CREATE OR REPLACE FUNCTION public.admin_move_profile_option(p_id uuid, p_step integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_row   public.profile_options;
  v_other public.profile_options;
  v_ids   uuid[];
  v_last  public.admin_log;
begin
  perform public.require_admin();
  if p_step is null or p_step not in (-1, 1) then
    raise exception 'option_step_invalid' using errcode = 'check_violation';
  end if;
  select * into v_row from public.profile_options o where o.id = p_id;
  if not found then
    raise exception 'option_not_found' using errcode = 'no_data_found';
  end if;
  if v_row.retired_at is not null then
    raise exception 'option_retired' using errcode = 'check_violation';
  end if;
  perform pg_advisory_xact_lock(hashtext('profile_options:' || v_row.kind));

  -- Positions 1..n in the order shown, then the two swap.
  select array_agg(o.id order by o.position, o.label) into v_ids
    from public.profile_options o where o.kind = v_row.kind and o.retired_at is null;
  update public.profile_options o set position = s.i
    from unnest(v_ids) with ordinality as s(id, i) where o.id = s.id;
  select * into v_row from public.profile_options o where o.id = p_id;
  select * into v_other from public.profile_options o
   where o.kind = v_row.kind and o.retired_at is null and o.position = v_row.position + p_step;
  if not found then
    return;
  end if;
  update public.profile_options set position = v_other.position where id = v_row.id;
  update public.profile_options set position = v_row.position where id = v_other.id;

  -- One line while she keeps ordering the same list: her last line moves on.
  select * into v_last from public.admin_log l order by l.at desc, l.id desc limit 1;
  if found and v_last.action = 'options_reordered' and v_last.actor_id = auth.uid()
     and v_last.detail ->> 'kind' = v_row.kind and v_last.at > clock_timestamp() - interval '10 minutes' then
    update public.admin_log set at = clock_timestamp() where id = v_last.id;
  else
    perform public.admin_log_write('options_reordered', null, null, jsonb_build_object('kind', v_row.kind));
  end if;
end;
$function$
;
