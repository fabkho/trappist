CREATE OR REPLACE FUNCTION public.feed_page(p_filter text DEFAULT 'all'::text, p_before timestamp with time zone DEFAULT NULL::timestamp with time zone, p_before_id uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_filter is null or p_filter not in ('all', 'friends') then
    raise exception 'feed_filter_invalid' using errcode = 'check_violation';
  end if;
  return coalesce((
    select jsonb_agg(public.feed_post(x.id) order by x.created_at desc, x.id desc)
      from (select p.id, p.created_at
              from public.feed_posts p
             where p.pinned_at is null
               and (p_before is null
                    or (p.created_at, p.id) < (p_before, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
               and (p_filter = 'all' or p.author_id = auth.uid() or public.feed_is_friend(p.author_id))
             order by p.created_at desc, p.id desc
             limit v_limit) x), '[]'::jsonb);
end;
$function$
;
