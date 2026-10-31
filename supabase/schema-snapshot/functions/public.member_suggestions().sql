CREATE OR REPLACE FUNCTION public.member_suggestions()
 RETURNS TABLE(member_id uuid, reasons jsonb)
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
  perform public.matching_cache_fresh();

  -- Unfinished, banned or hidden: she has no side, so nobody to suggest (or is not asked).
  return query
    select o.id, c.reasons
      from public.matching_cache_meta m
      join public.matching_cache me on me.id = v_uid
      join public.matching_cache o on o.id <> v_uid
      join public.accounts a on a.id = o.id
     cross join lateral public.matching_compare(me.side, o.side, m.df, m.n) c
     where a.in_suggestions
       and not a.is_host
       and public.member_visible(o.id)
       -- Connected, asked or asked by her (as she sees it), or declined by her.
       and not exists (
             select 1 from public.connections cn
              where ((cn.requester_id = v_uid and cn.addressee_id = o.id)
                     or (cn.requester_id = o.id and cn.addressee_id = v_uid))
                and (public.connection_view(cn, v_uid) <> 'none'
                     or (cn.status = 'declined' and cn.addressee_id = v_uid)))
       -- At least one thing to say about her besides Gesprächsstoff.
       and jsonb_path_exists(c.reasons, '$[*] ? (@.kind != "spark")')
     order by c.score desc, o.id
     limit 6;
end;
$function$
;
