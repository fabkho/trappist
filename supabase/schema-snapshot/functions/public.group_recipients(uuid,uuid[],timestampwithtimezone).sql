CREATE OR REPLACE FUNCTION public.group_recipients(p_conversation uuid, p_people uuid[], p_since timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  with who as materialized (
    select p from unnest(p_people) p
     where p is not null
       and public.profile_is_complete(p) and not public.is_banned(p) and not public.profile_hidden(p)
  ),
  grp as (
    select g.history from public.chat_groups g where g.conversation_id = p_conversation
  )
  select m.member_id
    from public.chat_group_members m
    cross join grp
   where m.conversation_id = p_conversation
     and m.left_at is null
     and (p_since is null or grp.history = 'all' or m.joined_at <= p_since)
     and public.group_member_active(m.conversation_id, m.member_id)
     and not exists (select 1 from unnest(p_people) p
                      where p is not null and p <> m.member_id
                        and (p not in (select w.p from who w) or public.blocked_between(m.member_id, p)));
$function$
;
