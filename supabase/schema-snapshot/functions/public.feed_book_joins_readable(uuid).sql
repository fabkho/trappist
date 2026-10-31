CREATE OR REPLACE FUNCTION public.feed_book_joins_readable(p_post uuid)
 RETURNS SETOF feed_book_joins
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null
     or not public.profile_is_complete(v_me)
     or public.is_banned(v_me)
     or not public.feed_post_visible(p_post) then
    return;
  end if;
  return query
    select j.*
      from public.feed_book_joins j
      join public.profiles pr on pr.id = j.account_id and pr.completed_at is not null
      join public.accounts a on a.id = j.account_id and a.banned_at is null and (a.id = v_me or not a.hidden)
     where j.post_id = p_post
       and not exists (select 1 from public.blocks b
                        where (b.blocker_id = v_me and b.blocked_id = j.account_id)
                           or (b.blocker_id = j.account_id and b.blocked_id = v_me));
end;
$function$
;
