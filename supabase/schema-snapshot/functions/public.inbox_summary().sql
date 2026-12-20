CREATE OR REPLACE FUNCTION public.inbox_summary()
 RETURNS TABLE(unread_total integer, unread_conversations integer, incoming_requests integer, open_invitations integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  with visible as (
    select v.id
      from public.conversations v
     where auth.uid() in (v.member_a, v.member_b)
       and public.conversation_party(v.id)
  ), unread as (
    select m.conversation_id, count(*)::int as n
      from public.messages m
      join public.conversations v on v.id = m.conversation_id
      left join public.conversation_states cs
        on cs.member_id = auth.uid() and cs.conversation_id = v.id
     where m.conversation_id in (select id from visible)
       and not (cs.hidden_at is not null
                and coalesce(v.last_message_at, '-infinity'::timestamptz) <= cs.hidden_at)
       and m.kind <> 'system' and m.sender_id is distinct from auth.uid() and m.read_at is null
     group by m.conversation_id
  ), group_unread as (
    select x.conversation_id, x.n
      from (
        select me.conversation_id,
               case when me.last_read_at >= (select cv.last_message_at from public.conversations cv where cv.id = me.conversation_id)
                    then 0
                    else (select count(*)::int
                            from public.group_messages_readable(me.conversation_id, p_after => me.last_read_at, p_limit => 100,
                                                                p_not_by => auth.uid(), p_no_system => true)) end as n
          from public.chat_group_members me
         where me.member_id = auth.uid() and me.left_at is null
           and not coalesce(me.muted_until > now(), false)
           and public.group_member_active(me.conversation_id, me.member_id)) x
     where x.n > 0
  ), counted as (
    select * from unread union all select * from group_unread
  )
  select coalesce((select sum(n)::int from counted), 0),
         (select count(*)::int from counted),
         (select count(*)::int from public.connections c
           where c.addressee_id = auth.uid()
             and public.connection_view(c, auth.uid()) = 'incoming'
             and public.visible_between(auth.uid(), c.requester_id)),
         (select count(*)::int from public.feed_book_joins j
           where j.account_id = auth.uid()
             and j.chat_dismissed_at is null
             and public.buddy_group_invited(j.post_id, auth.uid())
             and public.feed_visible_to(j.post_id, auth.uid()));
$function$
;
