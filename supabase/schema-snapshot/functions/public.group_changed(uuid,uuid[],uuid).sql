CREATE OR REPLACE FUNCTION public.group_changed(p_conversation uuid, p_also uuid[] DEFAULT '{}'::uuid[], p_skip uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_member uuid;
begin
  for v_member in
    select t.id from (
      select m.member_id as id from public.chat_group_members m
       where m.conversation_id = p_conversation and m.left_at is null
         and public.group_member_active(m.conversation_id, m.member_id)
      union
      select a from unnest(p_also) a where a is not null
    ) t
     where t.id is distinct from p_skip
  loop
    perform realtime.send(jsonb_build_object('conversation_id', p_conversation),
                          'group.changed', public.member_topic(v_member), true);
  end loop;
end;
$function$
;
