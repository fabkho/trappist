CREATE OR REPLACE FUNCTION public.feed_visible_to(p_post uuid, p_viewer uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select p_viewer is not null and exists (
    select 1 from public.feed_posts p
     where p.id = p_post
       and (p.author_id = p_viewer
            or (p.hidden_at is null
                and public.visible_between(p_viewer, p.author_id)
                and not public.profile_hidden(p.author_id)
                and (p.visibility = 'all'
                     or exists (select 1 from public.connections c
                                 where c.status = 'accepted'
                                   and ((c.requester_id = p_viewer and c.addressee_id = p.author_id)
                                     or (c.requester_id = p.author_id and c.addressee_id = p_viewer)))))));
$function$
;
