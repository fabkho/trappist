CREATE OR REPLACE FUNCTION public.preview_buddy_group(p_post uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_group public.chat_groups;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  select g.* into v_group from public.chat_groups g where g.source_post_id = p_post;
  if v_group.conversation_id is null
     or not public.feed_post_visible(p_post)
     or not (public.buddy_group_invited(p_post, v_uid) or public.group_member_active(v_group.conversation_id, v_uid)) then
    return null;
  end if;
  return jsonb_build_object(
    'conversation_id', v_group.conversation_id,
    'title', v_group.title,
    'book', v_group.book,
    'opened_by', (select jsonb_build_object('id', pr.id, 'name', pr.name, 'avatar_path', pr.avatar_path,
                                            'updated_at', pr.updated_at)
                    from public.feed_posts fp join public.profiles pr on pr.id = fp.author_id
                   where fp.id = p_post),
    'member_count', (select count(*)::int from public.chat_group_members m
                      where m.conversation_id = v_group.conversation_id and m.left_at is null
                        and m.member_id <> v_uid
                        and public.visible_between(v_uid, m.member_id)
                        and not public.blocked_between(v_uid, m.member_id)
                        and (not public.profile_hidden(m.member_id))
                        and m.member_id <> (select fp.author_id from public.feed_posts fp where fp.id = p_post)),
    'faces', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'avatar_path', x.avatar_path, 'updated_at', x.updated_at)
                       order by x.joined_at, x.id)
        from (select pr.id, pr.name, pr.avatar_path, pr.updated_at, m.joined_at
                from public.chat_group_members m
                join public.profiles pr on pr.id = m.member_id
               where m.conversation_id = v_group.conversation_id and m.left_at is null
                 and m.member_id <> v_uid
                 and public.visible_between(v_uid, m.member_id)
                 and not public.blocked_between(v_uid, m.member_id)
                 and not public.profile_hidden(m.member_id)
                 and m.member_id <> (select fp.author_id from public.feed_posts fp where fp.id = p_post)
               order by m.joined_at, m.member_id
               limit 3) x), '[]'::jsonb));
end;
$function$
;
