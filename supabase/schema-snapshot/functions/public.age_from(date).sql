CREATE OR REPLACE FUNCTION public.age_from(p_birth_date date)
 RETURNS integer
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  with t as (select (now() at time zone 'Europe/Berlin')::date as today)
  select (extract(year from t.today) - extract(year from p_birth_date))::integer
         - case when t.today < public.birthday_in(p_birth_date, extract(year from t.today)::integer)
                then 1 else 0 end
    from t;
$function$
;
