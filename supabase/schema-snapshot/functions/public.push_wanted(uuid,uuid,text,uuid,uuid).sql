CREATE OR REPLACE FUNCTION public.push_wanted(p_recipient uuid, p_actor uuid, p_kind text, p_post uuid DEFAULT NULL::uuid, p_conversation uuid DEFAULT NULL::uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select p_recipient is not null
     and not public.is_banned(p_recipient)
     and exists (select 1 from public.push_subscriptions s where s.profile_id = p_recipient)
     and case
           when p_kind in ('orga_mail_cap', 'orga_mail_fallback', 'orga_mail_failed') then
             exists (select 1 from public.accounts a
                      where a.id = p_recipient and a.role = 'admin' and a.banned_at is null)
             and coalesce((select n.orga_mail from public.notification_prefs n where n.profile_id = p_recipient), true)
           when p_kind = 'birthday' then
             exists (select 1 from public.accounts a
                      where a.id = p_recipient and a.role = 'admin' and a.banned_at is null)
             and coalesce((select n.birthdays from public.notification_prefs n where n.profile_id = p_recipient), true)
           when p_kind = 'chapter_reply' then
             p_actor is not null
             and p_conversation is not null
             and p_recipient <> p_actor
             and not public.blocked_between(p_recipient, p_actor)
             and not public.is_banned(p_actor)
             and not public.profile_hidden(p_actor)
             and exists (select 1 from public.chat_groups g where g.conversation_id = p_conversation)
             and coalesce((select n.buddy_replies from public.notification_prefs n where n.profile_id = p_recipient), true)
             and public.group_member_active(p_conversation, p_recipient)
             -- The group's mute silences it too: there is no mute per buddy read.
             and not coalesce((select m.muted_until > now()
                                 from public.chat_group_members m
                                where m.conversation_id = p_conversation and m.member_id = p_recipient), false)
           when p_kind in ('group_message', 'group_added', 'group_invite') then
             p_actor is not null
             and p_conversation is not null
             and p_recipient <> p_actor
             and not public.blocked_between(p_recipient, p_actor)
             and not public.is_banned(p_actor)
             and not public.profile_hidden(p_actor)
             and exists (select 1 from public.chat_groups g where g.conversation_id = p_conversation)
             and coalesce((select n.groups from public.notification_prefs n where n.profile_id = p_recipient), true)
             and case
                   -- Invited, not yet a member (D24); who is in already has no use for the invitation.
                   when p_kind = 'group_invite' then not public.group_member_active(p_conversation, p_recipient)
                   else public.group_member_active(p_conversation, p_recipient)
                        -- A mute silences the messages, not „you were added“; a community's own switch (notify,
                        -- false on entry) silences the messages too, never the invitation or the addition.
                        and (p_kind <> 'group_message'
                             or (coalesce((select m.notify
                                             from public.chat_group_members m
                                            where m.conversation_id = p_conversation and m.member_id = p_recipient), true)
                                 and not coalesce((select m.muted_until > now()
                                                     from public.chat_group_members m
                                                    where m.conversation_id = p_conversation and m.member_id = p_recipient), false)))
                 end
           else
             p_actor is not null
             and (p_recipient <> p_actor or p_kind = 'feed_poll_ended')
             and not public.blocked_between(p_recipient, p_actor)
             and not public.is_banned(p_actor)
             and p_kind in ('message', 'request', 'accept',
                            'feed_comment', 'feed_reply', 'feed_reaction', 'feed_poll_ended', 'feed_pinned', 'feed_friend_post')
             and coalesce((select case p_kind
                                    when 'message' then n.messages
                                    when 'request' then n.requests
                                    when 'accept'  then n.accepts
                                    when 'feed_comment' then n.feed_comments
                                    when 'feed_reply' then n.feed_replies
                                    when 'feed_reaction' then n.feed_reactions
                                    when 'feed_poll_ended' then n.feed_poll_ended
                                    when 'feed_pinned' then n.feed_pinned
                                    when 'feed_friend_post' then n.feed_friend_posts
                                  end
                             from public.notification_prefs n
                            where n.profile_id = p_recipient),
                          p_kind not in ('feed_reaction', 'feed_friend_post'))
             and (p_kind in ('message', 'request', 'accept')
                  or (p_post is not null and public.feed_visible_to(p_post, p_recipient)))
         end;
$function$
;
