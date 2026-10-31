CREATE OR REPLACE FUNCTION public.chat_groups_photo_trash()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  if old.photo_path is not null and (tg_op = 'DELETE' or new.photo_path is distinct from old.photo_path) then
    insert into public.chat_media_trash (path, bucket)
    values (old.photo_path, 'chat-group-photos'),
           (regexp_replace(old.photo_path, '\.jpg$', '-256.jpg'), 'chat-group-photos')
    on conflict do nothing;
    if coalesce(current_setting('chat_media.kicked', true), '') <> 'on' then
      perform set_config('chat_media.kicked', 'on', true);
      perform public.chat_media_sweep_kick();
    end if;
  end if;
  return null;
end;
$function$
;
