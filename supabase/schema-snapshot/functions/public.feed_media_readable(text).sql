CREATE OR REPLACE FUNCTION public.feed_media_readable(p_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select auth.uid() is not null
     and (split_part(p_name, '/', 1) = auth.uid()::text
          or exists (select 1 from public.feed_post_images i
                      where i.path = p_name and public.feed_post_visible(i.post_id))
          or (public.is_admin()
              and exists (select 1 from public.feed_post_images i
                            join public.reports r on r.post_id = i.post_id and r.resolved_at is null
                           where i.path = p_name)));
$function$
;
