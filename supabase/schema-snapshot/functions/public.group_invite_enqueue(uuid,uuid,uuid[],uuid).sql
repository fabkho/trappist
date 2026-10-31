CREATE OR REPLACE FUNCTION public.group_invite_enqueue(p_conversation uuid, p_author uuid, p_recipients uuid[], p_post uuid DEFAULT NULL::uuid)
 RETURNS integer
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select public.push_enqueue_many(p_recipients, 'group_invite', p_author, p_conversation, null, p_post);
$function$
;
