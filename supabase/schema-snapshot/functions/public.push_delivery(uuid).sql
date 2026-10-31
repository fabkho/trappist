CREATE OR REPLACE FUNCTION public.push_delivery(p_event uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select jsonb_build_object(
           'id', e.id,
           'kind', e.kind,
           'conversation_id', e.conversation_id,
           'post_id', e.post_id,
           'media', e.media,
           'wanted', public.push_wanted(e.recipient, e.actor, e.kind, e.post_id, e.conversation_id)
                      and (e.kind <> 'birthday'
                           or exists (select 1 from public.birthday_members((e.created_at at time zone 'Europe/Berlin')::date, e.recipient))),
           'birthdays', case when e.kind = 'birthday' then (
                          select coalesce(jsonb_agg(jsonb_build_object('first_name', b.first_name, 'age', b.age) order by b.name, b.id), '[]'::jsonb)
                            from public.birthday_members((e.created_at at time zone 'Europe/Berlin')::date, e.recipient) b) end,
           'own', e.recipient = e.actor,
           'group_title', (select g.title from public.chat_groups g
                            where g.conversation_id = e.conversation_id and e.kind like 'group\_%'),
           'chapter', (select jsonb_build_object('buddy_read_id', c.buddy_read_id, 'position', c.position, 'kind', c.kind,
                                             'book_title', b.book_title, 'title', c.title)
                     from public.messages m
                     join public.buddy_read_chapters c on c.id = m.chapter_id
                     join public.buddy_reads b on b.id = c.buddy_read_id
                    where m.id = e.message_id and e.kind = 'chapter_reply'),
           'actor_first_name', (select (regexp_split_to_array(btrim(p.name), '\s+'))[1]
                                  from public.profiles p where p.id = e.actor),
           'subscriptions', coalesce((
             select jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint,
                                                 'p256dh', s.p256dh, 'auth', s.auth)
                              order by s.created_at)
               from public.push_subscriptions s
              where s.profile_id = e.recipient), '[]'::jsonb))
    from public.push_events e
   where e.id = p_event
     and e.sent_at is null
     and e.error is null;
$function$
;
