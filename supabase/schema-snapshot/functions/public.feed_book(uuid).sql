CREATE OR REPLACE FUNCTION public.feed_book(p_post uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_book public.feed_book_posts;
  v_count integer;
  v_faces jsonb;
  v_group public.chat_groups;
begin
  if v_uid is null or not public.feed_post_visible(p_post) then
    return null;
  end if;
  select * into v_book from public.feed_book_posts b where b.post_id = p_post;
  if not found then
    return null;
  end if;
  select g.* into v_group from public.chat_groups g where g.source_post_id = p_post;
  select count(*)::int,
         coalesce(jsonb_agg(jsonb_build_object('id', pr.id, 'name', pr.name, 'avatar_path', pr.avatar_path,
                                               'updated_at', pr.updated_at)
                            order by x.n) filter (where x.n <= 3), '[]'::jsonb)
    into v_count, v_faces
    from (select r.account_id, row_number() over (order by r.created_at, r.account_id) as n
            from public.feed_book_joins_readable(p_post) r) x
    join public.profiles pr on pr.id = x.account_id;
  return jsonb_build_object(
    'status', v_book.status,
    'title', v_book.book_title,
    'author', v_book.book_author,
    'cover', v_book.book_cover,
    'isbn', v_book.book_isbn,
    'blurb', v_book.book_blurb,
    'progress_page', v_book.progress_page,
    'page_count', v_book.page_count,
    'rating', v_book.rating,
    'verdict', v_book.verdict,
    'starts_on', v_book.starts_on,
    'quote', v_book.quote,
    'quote_page', v_book.quote_page,
    'joined', exists (select 1 from public.feed_book_joins j where j.post_id = p_post and j.account_id = v_uid),
    'join_count', v_count,
    'joiners', v_faces,
    'group_id', v_group.conversation_id,
    'in_group', v_group.conversation_id is not null and public.group_member_active(v_group.conversation_id, v_uid),
    'invited', v_group.conversation_id is not null and public.buddy_group_invited(p_post, v_uid),
    'group_open', v_group.conversation_id is not null and not v_group.entry_closed);
end;
$function$
;
