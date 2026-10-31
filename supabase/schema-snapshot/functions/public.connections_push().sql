CREATE OR REPLACE FUNCTION public.connections_push()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  begin
    if new.status = 'pending'
       and (tg_op = 'INSERT' or old.status <> 'pending' or old.id is distinct from new.id
            or old.addressee_id is distinct from new.addressee_id) then
      perform public.push_enqueue(new.addressee_id, 'request', new.requester_id, null);
    elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
      perform public.push_enqueue(new.requester_id, 'accept', new.addressee_id,
        (select v.id from public.conversations v where v.connection_id = new.id));
    end if;
  exception when others then
    raise warning 'push: connection % not queued: %', new.id, sqlerrm;
  end;
  return null;
end;
$function$
;
