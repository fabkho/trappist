CREATE OR REPLACE FUNCTION public.add_comment(p_post uuid, p_parent uuid, p_body text, p_client_id uuid, p_reply_to uuid DEFAULT NULL::uuid, p_media_url text DEFAULT NULL::text, p_media_width integer DEFAULT NULL::integer, p_media_height integer DEFAULT NULL::integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_body text := nullif(btrim(coalesce(p_body, ''), E' \t\n\r'), '');
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not public.member_visible(v_uid) then
    raise exception 'feed_not_allowed' using errcode = 'insufficient_privilege';
  end if;
  if public.profile_hidden(v_uid) then
    raise exception 'feed_author_hidden' using errcode = 'check_violation';
  end if;
  if p_client_id is null then
    raise exception 'feed_client_id_missing' using errcode = 'check_violation';
  end if;
  if v_body is null and p_media_url is null then
    raise exception 'feed_comment_empty' using errcode = 'check_violation';
  end if;
  if char_length(v_body) > 1000 then
    raise exception 'feed_comment_too_long' using errcode = 'check_violation';
  end if;
  if p_media_url is not null
     and (char_length(p_media_url) > 500
          or p_media_url !~ '^https://static[0-9]*\.klipy\.com/[A-Za-z0-9._~%/+=?&-]+$'
          or p_media_width is null or p_media_height is null
          or p_media_width not between 1 and 10000 or p_media_height not between 1 and 10000) then
    raise exception 'feed_comment_media_invalid' using errcode = 'check_violation';
  end if;
  if p_media_url is null and (p_media_width is not null or p_media_height is not null) then
    raise exception 'feed_comment_media_invalid' using errcode = 'check_violation';
  end if;
  if not public.feed_post_visible(p_post) then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  if exists (select 1 from public.feed_posts p where p.id = p_post and p.hidden_at is not null) then
    raise exception 'feed_post_hidden' using errcode = 'check_violation';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('feed_comment:' || v_uid::text, 0));
  select c.id into v_id from public.feed_comments c where c.author_id = v_uid and c.client_id = p_client_id;
  if v_id is not null then
    return v_id;
  end if;
  if (select count(*) from public.feed_comments c
       where c.author_id = v_uid and c.created_at > now() - interval '24 hours') >= 100 then
    raise exception 'feed_comment_rate_limited' using errcode = 'check_violation';
  end if;

  -- The comment she answers must be there for her, not deleted or hidden, and (the trigger checks) top level.
  if p_parent is not null
     and not exists (select 1 from public.feed_comments_readable(p_post) c
                      where c.id = p_parent and c.deleted_at is null and c.hidden_at is null) then
    raise exception 'feed_comment_parent_invalid' using errcode = 'check_violation';
  end if;
  if p_reply_to is not null
     and (p_parent is null
          or not exists (select 1 from public.feed_comments_readable(p_post) c
                          where c.id = p_reply_to and c.deleted_at is null and c.hidden_at is null)) then
    raise exception 'feed_comment_parent_invalid' using errcode = 'check_violation';
  end if;

  insert into public.feed_comments (post_id, author_id, parent_id, reply_to_id, body, client_id,
                                    media_url, media_width, media_height)
  values (p_post, v_uid, p_parent, p_reply_to, v_body, p_client_id, p_media_url, p_media_width, p_media_height)
  returning id into v_id;
  return v_id;
end;
$function$
;
