CREATE OR REPLACE FUNCTION public.feed_comments_one_level()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_parent public.feed_comments;
  v_to public.feed_comments;
begin
  if new.parent_id is null then
    if new.reply_to_id is not null then
      raise exception 'feed_comment_parent_invalid' using errcode = 'check_violation';
    end if;
    return new;
  end if;
  select * into v_parent from public.feed_comments where id = new.parent_id;
  if not found or v_parent.parent_id is not null or v_parent.post_id <> new.post_id then
    raise exception 'feed_comment_parent_invalid' using errcode = 'check_violation';
  end if;
  if new.reply_to_id is not null then
    select * into v_to from public.feed_comments where id = new.reply_to_id;
    if not found or (v_to.id <> new.parent_id and v_to.parent_id is distinct from new.parent_id) then
      raise exception 'feed_comment_parent_invalid' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$function$
;
