CREATE OR REPLACE FUNCTION public.feed_poll_voters(p_post uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.feed_polls f where f.post_id = p_post) or not public.feed_post_visible(p_post) then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  if not exists (select 1 from public.feed_posts p where p.id = p_post and p.author_id = v_uid) then
    raise exception 'feed_poll_not_author' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'option_id', o.id,
             'voters', coalesce((
               select jsonb_agg(jsonb_build_object(
                        'id', pr.id, 'name', pr.name, 'avatar_path', pr.avatar_path,
                        'updated_at', pr.updated_at, 'voted_at', v.created_at)
                      order by v.created_at, v.voter_id)
                 from public.feed_poll_votes v
                 join public.profiles pr on pr.id = v.voter_id
                where v.option_id = o.id
                  and (v.voter_id = v_uid or public.visible_between(v_uid, v.voter_id))), '[]'::jsonb))
           order by o.position)
      from public.feed_poll_options o
     where o.post_id = p_post), '[]'::jsonb);
end;
$function$
;
