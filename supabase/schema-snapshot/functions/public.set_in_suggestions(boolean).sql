CREATE OR REPLACE FUNCTION public.set_in_suggestions(p_on boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_on is null then
    raise exception 'in_suggestions_required' using errcode = 'check_violation';
  end if;
  update public.accounts set in_suggestions = p_on where id = v_uid;
  if not found then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  return p_on;
end;
$function$
;
