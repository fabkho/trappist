CREATE OR REPLACE FUNCTION public.message_as_read(m messages)
 RETURNS messages
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  if m.hidden_at is not null and m.sender_id is distinct from auth.uid() then
    m.kind := 'text';
    m.body := '';
    m.media_kind := null;
    m.media_path := null;
    m.media_url := null;
    m.media_width := null;
    m.media_height := null;
    m.media_duration_ms := null;
    m.media_peaks := null;
    m.book := null;
    m.reply_to := null;
  end if;
  return m;
end;
$function$
;
