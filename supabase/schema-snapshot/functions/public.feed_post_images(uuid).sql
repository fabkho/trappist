CREATE OR REPLACE FUNCTION public.feed_post_images(p_post uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select case when public.feed_post_visible(p_post)
              then coalesce((select jsonb_agg(jsonb_build_object('path', i.path, 'width', i.width,
                                                                 'height', i.height, 'kind', i.media_kind)
                                              order by i.position)
                               from public.feed_post_images i where i.post_id = p_post), '[]'::jsonb)
              else '[]'::jsonb end;
$function$
;
