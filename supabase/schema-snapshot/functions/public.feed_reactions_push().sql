CREATE OR REPLACE FUNCTION public.feed_reactions_push()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_author uuid;
begin
  begin
    select p.author_id into v_author from public.feed_posts p where p.id = new.post_id;
    if v_author is not null
       and not exists (select 1 from public.push_events e
                        where e.kind = 'feed_reaction' and e.recipient = v_author and e.post_id = new.post_id
                          and e.created_at > now() - interval '1 hour') then
      perform public.push_enqueue(v_author, 'feed_reaction', new.account_id, null, null, new.post_id, null);
    end if;
  exception when others then
    raise warning 'push: reaction on % not queued: %', new.post_id, sqlerrm;
  end;
  return null;
end;
$function$
;
