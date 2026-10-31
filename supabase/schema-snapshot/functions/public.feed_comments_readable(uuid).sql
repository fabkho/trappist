CREATE OR REPLACE FUNCTION public.feed_comments_readable(p_post uuid)
 RETURNS SETOF feed_comments
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_me uuid := auth.uid();
  v_ok boolean;
begin
  if v_me is null or not public.feed_post_visible(p_post) then
    return;
  end if;
  v_ok := public.profile_is_complete(v_me) and not public.is_banned(v_me);
  return query
    with seen as (
      select pr.id
        from (select distinct c.author_id from public.feed_comments c
               where c.post_id = p_post and c.author_id is not null and c.author_id <> v_me) au
        join public.profiles pr on pr.id = au.author_id and pr.completed_at is not null
        join public.accounts a on a.id = au.author_id and a.banned_at is null and not a.hidden
       where v_ok
         and not exists (select 1 from public.blocks b
                          where (b.blocker_id = v_me and b.blocked_id = au.author_id)
                             or (b.blocker_id = au.author_id and b.blocked_id = v_me))),
    ok as (
      select c.*
        from public.feed_comments c
       where c.post_id = p_post
         and (c.deleted_at is not null
              or c.author_id = v_me
              or c.author_id in (select s.id from seen s)))
    select o.*
      from ok o
     where o.parent_id is null
        or exists (select 1 from ok pc where pc.id = o.parent_id);
end;
$function$
;
