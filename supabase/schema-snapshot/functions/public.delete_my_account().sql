CREATE OR REPLACE FUNCTION public.delete_my_account()
 RETURNS void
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

  if exists (select 1 from public.accounts where id = v_uid and role = 'admin') then
    -- Two admins leaving at once must not both pass the check below.
    perform pg_advisory_xact_lock(hashtextextended('last_admin', 0));
    if not exists (select 1 from public.accounts
                    where role = 'admin' and banned_at is null and id <> v_uid) then
      raise exception 'account_last_admin' using errcode = 'check_violation';
    end if;
  end if;

  delete from auth.users where id = v_uid;
end;
$function$
;
