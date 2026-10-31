CREATE OR REPLACE FUNCTION public.get_notification_prefs()
 RETURNS TABLE(requests boolean, messages boolean, accepts boolean, feed_comments boolean, feed_replies boolean, feed_reactions boolean, feed_poll_ended boolean, feed_pinned boolean, feed_friend_posts boolean, orga_mail boolean, groups boolean, buddy_replies boolean, birthdays boolean, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  return query
    select coalesce(n.requests, true), coalesce(n.messages, true), coalesce(n.accepts, true),
           coalesce(n.feed_comments, true), coalesce(n.feed_replies, true), coalesce(n.feed_reactions, false),
           coalesce(n.feed_poll_ended, true), coalesce(n.feed_pinned, true), coalesce(n.feed_friend_posts, false),
           coalesce(n.orga_mail, true), coalesce(n.groups, true), coalesce(n.buddy_replies, true),
           coalesce(n.birthdays, true),
           n.updated_at
      from (select 1) as one
      left join public.notification_prefs n on n.profile_id = v_uid;
end;
$function$
;
