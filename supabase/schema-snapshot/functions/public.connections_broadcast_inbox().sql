CREATE OR REPLACE FUNCTION public.connections_broadcast_inbox()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_old public.connections;
  v_new public.connections;
  v_member uuid;
  v_other uuid;
  v_before text;
  v_after text;
begin
  if tg_op <> 'INSERT' then v_old := old; end if;
  if tg_op <> 'DELETE' then v_new := new; end if;

  for v_member in
    select distinct m from unnest(array[v_old.requester_id, v_old.addressee_id,
                                        v_new.requester_id, v_new.addressee_id]) as m
     where m is not null
  loop
    v_other := coalesce(public.connection_other(v_new, v_member), public.connection_other(v_old, v_member));
    if public.blocked_between(v_member, v_other) then
      continue;
    end if;
    v_before := public.connection_view(v_old, v_member);
    v_after := public.connection_view(v_new, v_member);
    -- A new id for the same state (a declined request asked again) is news too:
    -- the id is what she acts on.
    if v_before is distinct from v_after
       or (v_after <> 'none' and v_old.id is distinct from v_new.id) then
      perform realtime.send(
        jsonb_build_object('member_id', v_other, 'state', v_after),
        'inbox.changed', public.member_topic(v_member), true);
    end if;
  end loop;
  return null;
end;
$function$
;
