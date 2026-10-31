CREATE OR REPLACE FUNCTION public.feed_is_friend(p_other uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select exists (select 1 from public.connections c
                  where c.status = 'accepted'
                    and ((c.requester_id = auth.uid() and c.addressee_id = p_other)
                      or (c.requester_id = p_other and c.addressee_id = auth.uid())));
$function$
;
