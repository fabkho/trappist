CREATE OR REPLACE FUNCTION public.set_notification_prefs(p_requests boolean DEFAULT NULL::boolean, p_messages boolean DEFAULT NULL::boolean, p_accepts boolean DEFAULT NULL::boolean, p_feed_comments boolean DEFAULT NULL::boolean, p_feed_replies boolean DEFAULT NULL::boolean, p_feed_reactions boolean DEFAULT NULL::boolean, p_feed_poll_ended boolean DEFAULT NULL::boolean, p_feed_pinned boolean DEFAULT NULL::boolean, p_feed_friend_posts boolean DEFAULT NULL::boolean, p_orga_mail boolean DEFAULT NULL::boolean, p_groups boolean DEFAULT NULL::boolean, p_buddy_replies boolean DEFAULT NULL::boolean, p_birthdays boolean DEFAULT NULL::boolean)
 RETURNS TABLE(requests boolean, messages boolean, accepts boolean, feed_comments boolean, feed_replies boolean, feed_reactions boolean, feed_poll_ended boolean, feed_pinned boolean, feed_friend_posts boolean, orga_mail boolean, groups boolean, buddy_replies boolean, birthdays boolean, updated_at timestamp with time zone)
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
  if not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  -- Null leaves a switch as it is, so one toggle sends one value.
  insert into public.notification_prefs as n
    (profile_id, requests, messages, accepts,
     feed_comments, feed_replies, feed_reactions, feed_poll_ended, feed_pinned, feed_friend_posts, orga_mail, groups,
     buddy_replies, birthdays)
  values (v_uid, coalesce(p_requests, true), coalesce(p_messages, true), coalesce(p_accepts, true),
          coalesce(p_feed_comments, true), coalesce(p_feed_replies, true), coalesce(p_feed_reactions, false),
          coalesce(p_feed_poll_ended, true), coalesce(p_feed_pinned, true), coalesce(p_feed_friend_posts, false),
          coalesce(p_orga_mail, true), coalesce(p_groups, true), coalesce(p_buddy_replies, true),
          coalesce(p_birthdays, true))
  on conflict (profile_id) do update
    set requests          = coalesce(p_requests, n.requests),
        messages          = coalesce(p_messages, n.messages),
        accepts           = coalesce(p_accepts, n.accepts),
        feed_comments     = coalesce(p_feed_comments, n.feed_comments),
        feed_replies      = coalesce(p_feed_replies, n.feed_replies),
        feed_reactions    = coalesce(p_feed_reactions, n.feed_reactions),
        feed_poll_ended   = coalesce(p_feed_poll_ended, n.feed_poll_ended),
        feed_pinned       = coalesce(p_feed_pinned, n.feed_pinned),
        feed_friend_posts = coalesce(p_feed_friend_posts, n.feed_friend_posts),
        orga_mail         = coalesce(p_orga_mail, n.orga_mail),
        groups            = coalesce(p_groups, n.groups),
        buddy_replies     = coalesce(p_buddy_replies, n.buddy_replies),
        birthdays         = coalesce(p_birthdays, n.birthdays),
        updated_at        = now();

  return query select * from public.get_notification_prefs();
end;
$function$
;
