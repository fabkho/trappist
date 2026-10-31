CREATE OR REPLACE FUNCTION public.feed_poll_announce(p_post uuid, p_creator_too boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_author uuid;
  v_member uuid;
begin
  update public.feed_polls set ended_pushed_at = now() where post_id = p_post and ended_pushed_at is null;
  if not found then
    return;
  end if;
  begin
    select p.author_id into v_author from public.feed_posts p where p.id = p_post;
    for v_member in select distinct v.voter_id from public.feed_poll_votes v where v.post_id = p_post and v.voter_id <> v_author loop
      perform public.push_enqueue(v_member, 'feed_poll_ended', v_author, null, null, p_post, null);
    end loop;
    if p_creator_too then
      perform public.push_enqueue(v_author, 'feed_poll_ended', v_author, null, null, p_post, null);
    end if;
  exception when others then
    raise warning 'push: poll % end not queued: %', p_post, sqlerrm;
  end;
end;
$function$
;
