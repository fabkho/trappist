CREATE OR REPLACE FUNCTION public.chat_media_sweep_batch(p_limit integer DEFAULT 200, p_grace interval DEFAULT '24:00:00'::interval, p_bucket text DEFAULT 'chat-media'::text)
 RETURNS text[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_paths text[];
begin
  if p_bucket is null or p_bucket not in ('chat-media', 'feed-media', 'chat-group-photos') then
    raise exception 'sweep_bucket_unknown' using errcode = 'check_violation';
  end if;

  delete from public.chat_media_trash t
   where t.bucket = p_bucket
     and ((p_bucket = 'chat-media' and exists (select 1 from public.messages m where m.media_path = t.path))
          or (p_bucket = 'feed-media' and exists (select 1 from public.feed_post_images i where i.path = t.path))
          or (p_bucket = 'chat-group-photos'
              and exists (select 1 from public.chat_groups g
                           where g.photo_path = t.path or regexp_replace(g.photo_path, '\.jpg$', '-256.jpg') = t.path))
          or not exists (select 1 from storage.objects o where o.bucket_id = p_bucket and o.name = t.path));

  select coalesce(array_agg(x.path order by x.since), '{}') into v_paths
    from (
      select t.path, t.queued_at as since
        from public.chat_media_trash t
       where t.bucket = p_bucket
      union
      select o.name, o.created_at
        from storage.objects o
       where o.bucket_id = p_bucket
         and o.created_at < now() - p_grace
         and not (p_bucket = 'chat-media' and exists (select 1 from public.messages m where m.media_path = o.name))
         and not (p_bucket = 'feed-media' and exists (select 1 from public.feed_post_images i where i.path = o.name))
         and not (p_bucket = 'chat-group-photos'
                  and exists (select 1 from public.chat_groups g
                               where g.photo_path = o.name or regexp_replace(g.photo_path, '\.jpg$', '-256.jpg') = o.name))
       order by 2
       limit greatest(p_limit, 1)
    ) x;
  return v_paths;
end;
$function$
;
