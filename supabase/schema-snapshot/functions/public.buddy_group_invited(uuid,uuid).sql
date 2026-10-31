CREATE OR REPLACE FUNCTION public.buddy_group_invited(p_post uuid, p_member uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select exists (
    select 1
      from public.chat_groups g
      join public.feed_posts fp on fp.id = g.source_post_id
     where g.source_post_id = p_post
       and (not g.entry_closed or fp.author_id = p_member)
       and (fp.author_id = p_member
            or exists (select 1 from public.feed_book_joins j where j.post_id = p_post and j.account_id = p_member))
       and not exists (select 1 from public.chat_group_members m
                        where m.conversation_id = g.conversation_id and m.member_id = p_member
                          and (m.left_at is null or m.left_reason = 'removed'))
       and public.profile_is_complete(p_member)
       and not public.is_banned(p_member)
       and not public.profile_hidden(p_member)
       and not public.blocked_between(fp.author_id, p_member));
$function$
;
