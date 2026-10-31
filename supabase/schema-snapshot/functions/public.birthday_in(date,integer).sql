CREATE OR REPLACE FUNCTION public.birthday_in(p_birth_date date, p_year integer)
 RETURNS date
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select case
           when extract(month from p_birth_date) = 2 and extract(day from p_birth_date) = 29
                and not (p_year % 4 = 0 and (p_year % 100 <> 0 or p_year % 400 = 0))
             then make_date(p_year, 2, 28)
           else make_date(p_year, extract(month from p_birth_date)::integer,
                          extract(day from p_birth_date)::integer)
         end;
$function$
;
