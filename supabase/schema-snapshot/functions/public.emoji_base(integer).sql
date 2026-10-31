CREATE OR REPLACE FUNCTION public.emoji_base(c integer)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select c in (169, 174, 8252, 8265, 8482, 8505, 9410, 10548, 10549, 12336, 12349, 12951, 12953)
      or c between 8596 and 8618
      or c between 8986 and 9215
      or c between 9642 and 9726
      or c between 9728 and 10175
      or c between 11013 and 11093
      or (c between 126976 and 129791
          and c not between 127462 and 127487
          and c not between 127995 and 127999);
$function$
;
