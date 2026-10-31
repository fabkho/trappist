CREATE OR REPLACE FUNCTION public.edit_comment(p_id uuid, p_body text)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_body text := nullif(btrim(coalesce(p_body, ''), E' \t\n\r'), '');
  v_row public.feed_comments;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  select * into v_row from public.feed_comments c
   where c.id = p_id and c.author_id = v_uid and c.deleted_at is null for update;
  if not found or not public.feed_post_visible(v_row.post_id) then
    raise exception 'feed_comment_unavailable' using errcode = 'no_data_found';
  end if;
  if not public.member_visible(v_uid) or public.profile_hidden(v_uid) then
    raise exception 'feed_not_allowed' using errcode = 'insufficient_privilege';
  end if;
  if v_row.hidden_at is not null then
    raise exception 'feed_comment_hidden' using errcode = 'check_violation';
  end if;
  if v_body is null and v_row.media_url is null then
    raise exception 'feed_comment_empty' using errcode = 'check_violation';
  end if;
  if char_length(v_body) > 1000 then
    raise exception 'feed_comment_too_long' using errcode = 'check_violation';
  end if;
  if v_body is not distinct from v_row.body then
    return null;
  end if;
  update public.feed_comments set body = v_body where id = p_id returning edited_at into v_row.edited_at;
  return v_row.edited_at;
end;
$function$
;
