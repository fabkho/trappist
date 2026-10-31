CREATE OR REPLACE FUNCTION public.complete_profile()
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_missing text[];
  v_completed timestamptz;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  -- Locked so a concurrent edit cannot slip between the check and the stamp.
  select completed_at into v_completed from public.profiles where id = v_uid for update;
  if not found then
    raise exception 'profile_missing' using errcode = 'no_data_found';
  end if;

  v_missing := public.profile_missing(v_uid);
  if cardinality(v_missing) > 0 then
    -- One key, then what is missing after the colon, e.g.
    -- "profile_incomplete: birth_year, top_books".
    raise exception 'profile_incomplete: %', array_to_string(v_missing, ', ')
      using errcode = 'check_violation';
  end if;

  -- Idempotent: finishing twice keeps the first moment.
  if v_completed is null then
    update public.profiles set completed_at = now() where id = v_uid
    returning completed_at into v_completed;
  end if;

  return v_completed;
end;
$function$
;
