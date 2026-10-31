CREATE OR REPLACE FUNCTION public.feed_book_joiners(p_post uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_conv uuid;
  v_mine boolean;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.feed_book_posts b where b.post_id = p_post and b.status = 'buddy')
     or not public.feed_post_visible(p_post) then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  select exists (select 1 from public.feed_posts p where p.id = p_post and p.author_id = v_uid) into v_mine;
  select g.conversation_id into v_conv from public.chat_groups g where g.source_post_id = p_post;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', pr.id, 'name', pr.name, 'avatar_path', pr.avatar_path,
                                        'updated_at', pr.updated_at, 'joined_at', j.created_at)
                     || case when v_mine and v_conv is not null
                             then jsonb_build_object('in_chat', public.group_member_active(v_conv, pr.id))
                             else '{}'::jsonb end
                     order by j.created_at, j.account_id)
      from public.feed_book_joins_readable(p_post) j
      join public.profiles pr on pr.id = j.account_id), '[]'::jsonb);
end;
$function$
;
