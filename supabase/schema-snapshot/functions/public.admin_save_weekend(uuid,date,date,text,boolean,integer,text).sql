CREATE OR REPLACE FUNCTION public.admin_save_weekend(p_id uuid, p_starts_on date, p_ends_on date, p_location text, p_is_active boolean DEFAULT true, p_volume integer DEFAULT NULL::integer, p_title text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_old public.weekends;
  v_id uuid;
  v_name text;
  v_title text := nullif(btrim(coalesce(p_title, '')), '');
  v_volume integer;
  v_location text := btrim(coalesce(p_location, ''));
begin
  perform public.require_admin();
  if char_length(v_location) not between 2 and 80 then
    raise exception 'admin_weekend_location_invalid' using errcode = 'check_violation';
  end if;
  if p_starts_on is null or p_ends_on is null or p_ends_on < p_starts_on then
    raise exception 'admin_weekend_dates_invalid' using errcode = 'check_violation';
  end if;
  -- The form gives one name, not two.
  if p_volume is not null and v_title is not null then
    raise exception 'admin_weekend_volume_or_title' using errcode = 'check_violation';
  end if;
  if p_volume is not null and p_volume < 1 then
    raise exception 'admin_weekend_volume_invalid' using errcode = 'check_violation';
  end if;
  if v_title is not null and char_length(v_title) not between 2 and 40 then
    raise exception 'admin_weekend_title_invalid' using errcode = 'check_violation';
  end if;
  if p_volume is not null then
    if exists (select 1 from public.weekends w
                where w.volume = p_volume and (p_id is null or w.id <> p_id)) then
      raise exception 'admin_weekend_volume_taken' using errcode = 'unique_violation';
    end if;
  end if;

  if p_id is null then
    -- Neither given: a Volume, and the trigger hands out the next free number.
    insert into public.weekends (title, starts_on, ends_on, location, is_active, volume)
    values (v_title, p_starts_on, p_ends_on, v_location, coalesce(p_is_active, true), p_volume)
    returning id, volume, public.weekend_name(title, volume) into v_id, v_volume, v_name;
    perform public.admin_log_write('weekend_created', v_id, v_name,
      jsonb_build_object('starts_on', p_starts_on, 'ends_on', p_ends_on,
                         'is_active', coalesce(p_is_active, true), 'volume', v_volume, 'title', v_title));
    return v_id;
  end if;

  select * into v_old from public.weekends where id = p_id for update;
  if not found then
    raise exception 'admin_weekend_unavailable' using errcode = 'no_data_found';
  end if;

  update public.weekends
     set starts_on = p_starts_on, ends_on = p_ends_on, location = v_location,
         is_active = coalesce(p_is_active, v_old.is_active),
         -- One of the two is the name and the other goes; the trigger derives the title of a Volume.
         -- Neither given keeps what the weekend is.
         volume = case when v_title is not null then null
                       when p_volume is not null then p_volume
                       else v_old.volume end,
         title = case when p_volume is not null then null
                      when v_title is not null then v_title
                      else v_old.title end
   where id = p_id
   returning volume, public.weekend_name(title, volume) into v_volume, v_name;

  perform public.admin_log_write(
    case when v_old.is_active and not coalesce(p_is_active, v_old.is_active) then 'weekend_retired'
         when not v_old.is_active and coalesce(p_is_active, v_old.is_active) then 'weekend_restored'
         else 'weekend_updated' end,
    p_id, v_name,
    jsonb_build_object('starts_on', p_starts_on, 'ends_on', p_ends_on,
                       'is_active', coalesce(p_is_active, v_old.is_active), 'volume', v_volume, 'title', v_title));
  return p_id;
end;
$function$
;
