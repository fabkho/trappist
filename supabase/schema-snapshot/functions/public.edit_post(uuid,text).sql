CREATE OR REPLACE FUNCTION public.edit_post(p_id uuid, p_body text)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_body text := nullif(btrim(coalesce(p_body, ''), E' \t\n\r'), '');
  v_row public.feed_posts;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  select * into v_row from public.feed_posts p where p.id = p_id and p.author_id = v_uid for update;
  if not found then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  if v_row.kind = 'poll' then
    raise exception 'feed_kind_invalid' using errcode = 'check_violation';
  end if;
  if v_row.hidden_at is not null then
    raise exception 'feed_post_hidden' using errcode = 'check_violation';
  end if;
  if v_body is null and v_row.kind = 'text' then
    raise exception 'feed_body_empty' using errcode = 'check_violation';
  end if;
  if char_length(v_body) > 2000 then
    raise exception 'feed_body_too_long' using errcode = 'check_violation';
  end if;
  if v_body is not distinct from v_row.body then
    return null;
  end if;
  update public.feed_posts set body = v_body where id = p_id returning edited_at into v_row.edited_at;
  return v_row.edited_at;
end;
$function$
;
