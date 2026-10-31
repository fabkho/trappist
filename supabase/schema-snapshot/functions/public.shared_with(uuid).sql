CREATE OR REPLACE FUNCTION public.shared_with(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_id is null or p_id = v_uid or not public.member_visible(p_id)
     or public.is_host_account(p_id) or public.is_host_account(v_uid) then
    return null;
  end if;
  perform public.matching_cache_fresh();
  -- Null when either has no side (unfinished, banned, hidden).
  return (select c.reasons
            from public.matching_cache_meta m
            join public.matching_cache me on me.id = v_uid
            join public.matching_cache o on o.id = p_id
           cross join lateral public.matching_compare(me.side, o.side, m.df, m.n) c);
end;
$function$
;
