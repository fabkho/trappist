CREATE OR REPLACE FUNCTION public.my_blocks()
 RETURNS TABLE(member_id uuid, name text, avatar_path text, updated_at timestamp with time zone, blocked_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  -- Read past the gate: she cannot see these members anywhere else, which is
  -- the point, but she needs to recognise them to unblock one.
  select p.id, p.name, p.avatar_path, p.updated_at, b.created_at
    from public.blocks b
    join public.profiles p on p.id = b.blocked_id
   where b.blocker_id = auth.uid()
   order by b.created_at desc, p.id;
$function$
;
