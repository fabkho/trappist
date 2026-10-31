CREATE OR REPLACE FUNCTION public.feed_post_images_trash()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  insert into public.chat_media_trash (path, bucket) values (old.path, 'feed-media') on conflict do nothing;
  if coalesce(current_setting('chat_media.kicked', true), '') <> 'on' then
    perform set_config('chat_media.kicked', 'on', true);
    perform public.chat_media_sweep_kick();
  end if;
  return null;
end;
$function$
;
