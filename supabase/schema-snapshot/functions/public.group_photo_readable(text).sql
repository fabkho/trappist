CREATE OR REPLACE FUNCTION public.group_photo_readable(p_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select auth.uid() is not null
     and public.group_photo_conversation(p_name) is not null
     and (public.group_member_active(public.group_photo_conversation(p_name), auth.uid())
          -- A public community's picture is its public face: any complete, unbanned, visible member may sign it.
          or (exists (select 1 from public.chat_groups g
                       where g.conversation_id = public.group_photo_conversation(p_name)
                         and g.visibility = 'public')
              and public.profile_is_complete(auth.uid())
              and not public.is_banned(auth.uid())
              and not public.profile_hidden(auth.uid())));
$function$
;
