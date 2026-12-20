CREATE OR REPLACE FUNCTION public.group_buddy_reads(p_conversation uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_joined timestamptz;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not public.group_member_active(p_conversation, v_uid) then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.chat_groups g
              where g.conversation_id = p_conversation and g.visibility = 'public') then
    return '[]'::jsonb;
  end if;
  select m.joined_at into v_joined from public.chat_group_members m
   where m.conversation_id = p_conversation and m.member_id = v_uid;

  return coalesce((
    with seen as materialized (
      select v as id from public.group_visible_members(p_conversation) v
    )
    select jsonb_agg(jsonb_build_object(
             'id', b.id, 'status', b.status,
             'book', jsonb_strip_nulls(jsonb_build_object(
                       'title', b.book_title, 'author', b.book_author, 'cover', b.book_cover, 'isbn', b.book_isbn)),
             'source_post_id', case when b.source_post_id is not null and public.feed_post_visible(b.source_post_id)
                                    then b.source_post_id end,
             'chapter_count', n.chapters,
             'read_through', coalesce(k.read_through, 0),
             'read_through_title', (select c.title from public.buddy_read_chapters c
                                     where c.buddy_read_id = b.id and c.kind = 'chapter' and c.position = k.read_through),
             'unread', u.n,
             'created_at', b.created_at, 'finished_at', b.finished_at, 'archived_at', b.archived_at)
           order by case b.status when 'active' then 0 when 'finished' then 1 else 2 end, b.created_at, b.id)
      from public.buddy_reads b
      left join public.buddy_read_marks k on k.buddy_read_id = b.id and k.member_id = v_uid
      cross join lateral (select count(*)::integer as chapters
                            from public.buddy_read_chapters c
                           where c.buddy_read_id = b.id and c.kind = 'chapter') n
      cross join lateral (
        select count(*)::integer as n
          from public.buddy_read_chapters c
          join public.messages m on m.chapter_id = c.id
          left join public.buddy_read_cursors cur on cur.chapter_id = c.id and cur.member_id = v_uid
         where b.status <> 'archived'
           and c.buddy_read_id = b.id
           and (case when c.kind = 'chapter' then c.position <= coalesce(k.read_through, 0)
                     else n.chapters >= 1 and coalesce(k.read_through, 0) >= n.chapters end)
           and m.sender_id is distinct from v_uid
           and (m.sender_id is null or m.sender_id in (select id from seen))
           and m.created_at > coalesce(cur.last_read_at, v_joined)) u
     where b.conversation_id = p_conversation), '[]'::jsonb);
end;
$function$
;
