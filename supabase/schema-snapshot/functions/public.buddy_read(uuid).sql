CREATE OR REPLACE FUNCTION public.buddy_read(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_read public.buddy_reads;
  v_me public.chat_group_members;
  v_chapters jsonb;
  v_marks jsonb;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  select * into v_read from public.buddy_reads b where b.id = p_id;
  if not found or not public.group_member_active(v_read.conversation_id, v_uid) then
    raise exception 'buddy_read_unavailable' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.chat_groups g
              where g.conversation_id = v_read.conversation_id and g.visibility = 'public') then
    raise exception 'buddy_read_unavailable' using errcode = 'check_violation';
  end if;
  select * into v_me from public.chat_group_members m
   where m.conversation_id = v_read.conversation_id and m.member_id = v_uid;

  with seen as materialized (
    select v as id from public.group_visible_members(v_read.conversation_id) v
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id, 'position', c.position, 'kind', c.kind, 'title', case when c.kind = 'end' or v_me.role = 'admin'
                              or c.title ~ '^Kapitel [0-9]{1,4}(–[0-9]{1,4})?$'
                              or c.position <= coalesce((select k.read_through from public.buddy_read_marks k
                                                          where k.buddy_read_id = v_read.id and k.member_id = v_uid), 0)
                         then c.title end,
           'pages', case when c.start_page is not null
                         then jsonb_build_object('start', c.start_page, 'end', c.end_page) end,
           'count', coalesce(t.n, 0), 'unread', coalesce(t.unread, 0))
         order by c.position), '[]'::jsonb)
    into v_chapters
    from public.buddy_read_chapters c
    left join lateral (
      select count(*)::integer as n,
             (count(*) filter (where m.sender_id is distinct from v_uid
                                 and m.created_at > coalesce(cur.last_read_at, v_me.joined_at)))::integer as unread
        from public.messages m
        left join public.buddy_read_cursors cur on cur.chapter_id = c.id and cur.member_id = v_uid
       where m.chapter_id = c.id
         and (m.sender_id is null or m.sender_id in (select id from seen))
    ) t on true
   where c.buddy_read_id = p_id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'name', p.name, 'avatar_path', p.avatar_path, 'updated_at', p.updated_at,
           'read_through', k.read_through)
         order by m.joined_at, p.name, p.id), '[]'::jsonb)
    into v_marks
    from public.buddy_read_marks k
    join public.chat_group_members m on m.conversation_id = v_read.conversation_id and m.member_id = k.member_id
    join public.profiles p on p.id = k.member_id
   where k.buddy_read_id = p_id
     and m.left_at is null
     and public.group_member_active(m.conversation_id, m.member_id)
     and public.visible_between(v_uid, m.member_id)
     and (m.member_id = v_uid or not public.profile_hidden(m.member_id));

  return jsonb_build_object(
    'id', v_read.id,
    'conversation_id', v_read.conversation_id,
    'status', v_read.status,
    'book', jsonb_strip_nulls(jsonb_build_object(
              'title', v_read.book_title, 'author', v_read.book_author, 'cover', v_read.book_cover, 'isbn', v_read.book_isbn)),
    -- The call it was made for, only to a member who may read the post (it may be hidden by the Orga, or gone).
    'source_post_id', case when v_read.source_post_id is not null and public.feed_post_visible(v_read.source_post_id)
                           then v_read.source_post_id end,
    'chapters_from', v_read.chapters_from,
    'created_at', v_read.created_at,
    'finished_at', v_read.finished_at,
    'archived_at', v_read.archived_at,
    'chapters', v_chapters,
    'marks', v_marks,
    'read_through', coalesce((select k.read_through from public.buddy_read_marks k
                               where k.buddy_read_id = p_id and k.member_id = v_uid), 0),
    'can_manage', v_me.role = 'admin');
end;
$function$
;
