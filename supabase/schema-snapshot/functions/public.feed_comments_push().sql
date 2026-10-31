CREATE OR REPLACE FUNCTION public.feed_comments_push()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_post_author uuid;
  v_parent_author uuid;
  v_to_author uuid;
begin
  if new.author_id is null then
    return null;
  end if;
  begin
    if new.parent_id is null then
      select p.author_id into v_post_author from public.feed_posts p where p.id = new.post_id;
      perform public.push_enqueue(v_post_author, 'feed_comment', new.author_id, null, null, new.post_id, new.id);
    else
      select c.author_id into v_parent_author from public.feed_comments c where c.id = new.parent_id;
      perform public.push_enqueue(v_parent_author, 'feed_reply', new.author_id, null, null, new.post_id, new.id);
      if new.reply_to_id is not null then
        select c.author_id into v_to_author from public.feed_comments c where c.id = new.reply_to_id;
        if v_to_author is distinct from v_parent_author then
          perform public.push_enqueue(v_to_author, 'feed_reply', new.author_id, null, null, new.post_id, new.id);
        end if;
      end if;
    end if;
  exception when others then
    raise warning 'push: comment % not queued: %', new.id, sqlerrm;
  end;
  return null;
end;
$function$
;
