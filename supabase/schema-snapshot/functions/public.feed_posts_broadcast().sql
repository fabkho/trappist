CREATE OR REPLACE FUNCTION public.feed_posts_broadcast()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_member uuid;
  v_payload jsonb := jsonb_build_object('post_id', new.id, 'author_id', new.author_id, 'visibility', new.visibility);
begin
  if public.profile_hidden(new.author_id) then
    return null;
  end if;
  for v_member in
    select pr.id
      from public.profiles pr
     where pr.id <> new.author_id
       and public.visible_between(pr.id, new.author_id)
       and (new.visibility = 'all'
            or exists (select 1 from public.connections c
                        where c.status = 'accepted'
                          and ((c.requester_id = pr.id and c.addressee_id = new.author_id)
                            or (c.requester_id = new.author_id and c.addressee_id = pr.id))))
  loop
    perform realtime.send(v_payload, 'feed.new', public.member_topic(v_member), true);
  end loop;
  return null;
end;
$function$
;
