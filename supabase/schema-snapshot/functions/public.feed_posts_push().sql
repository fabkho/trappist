CREATE OR REPLACE FUNCTION public.feed_posts_push()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_friend uuid;
begin
  begin
    if public.profile_hidden(new.author_id) then
      return null;
    end if;
    for v_friend in
      select case when c.requester_id = new.author_id then c.addressee_id else c.requester_id end
        from public.connections c
       where c.status = 'accepted' and new.author_id in (c.requester_id, c.addressee_id)
    loop
      perform public.push_enqueue(v_friend, 'feed_friend_post', new.author_id, null, null, new.id, null);
    end loop;
  exception when others then
    raise warning 'push: post % not queued: %', new.id, sqlerrm;
  end;
  return null;
end;
$function$
;
