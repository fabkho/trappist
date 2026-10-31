CREATE OR REPLACE FUNCTION public.feed_comments_broadcast()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_member uuid;
  v_payload jsonb := jsonb_build_object('post_id', new.post_id);
begin
  if new.author_id is null or public.profile_hidden(new.author_id) then
    return null;
  end if;
  for v_member in
    select m.id
      from (select p.author_id as id from public.feed_posts p where p.id = new.post_id
            union
            select c.author_id from public.feed_comments c where c.post_id = new.post_id and c.author_id is not null) m
     where m.id <> new.author_id
       and public.visible_between(m.id, new.author_id)
       and public.feed_visible_to(new.post_id, m.id)
  loop
    perform realtime.send(v_payload, 'feed.comment', public.member_topic(v_member), true);
  end loop;
  return null;
end;
$function$
;
