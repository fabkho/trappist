CREATE OR REPLACE FUNCTION public.member_handles(p_id uuid)
 RETURNS TABLE(instagram text, goodreads text, reado text, tiktok text, fable text, bookie text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select h.instagram, h.goodreads, h.reado, h.tiktok, h.fable, h.bookie
    from public.profile_handles h
   where h.profile_id = p_id
     and auth.uid() is not null
     and (p_id = auth.uid()
          or (exists (select 1 from public.connections c
                       where c.status = 'accepted'
                         and ((c.requester_id = auth.uid() and c.addressee_id = p_id)
                              or (c.requester_id = p_id and c.addressee_id = auth.uid())))
              and public.visible_between(auth.uid(), p_id)
              and public.visible_between(p_id, auth.uid())));
$function$
;
