CREATE OR REPLACE FUNCTION public.group_invitation_changed(p_post uuid, p_conversation uuid, p_members uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_conv uuid := p_conversation;
  v_member uuid;
begin
  if v_conv is null then
    select g.conversation_id into v_conv from public.chat_groups g where g.source_post_id = p_post;
    if v_conv is null then
      return;
    end if;
  end if;
  for v_member in select distinct m from unnest(coalesce(p_members, '{}')) m where m is not null loop
    perform realtime.send(jsonb_build_object('post_id', p_post, 'conversation_id', v_conv),
                          'group.invitation', public.member_topic(v_member), true);
  end loop;
end;
$function$
;
