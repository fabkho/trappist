CREATE OR REPLACE FUNCTION public.profile_option_label(p_kind text, p_label text, p_except uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v text := btrim(regexp_replace(coalesce(p_label, ''), '\s+', ' ', 'g'));
begin
  if v = '' then
    raise exception 'option_label_missing' using errcode = 'check_violation';
  end if;
  if char_length(v) > 40 then
    raise exception 'option_label_too_long' using errcode = 'check_violation';
  end if;
  if lower(v) = 'andere'
     or exists (select 1 from public.profile_options o
                 where o.kind = p_kind and o.retired_at is null and lower(o.label) = lower(v)
                   and o.id is distinct from p_except) then
    raise exception 'option_label_taken' using errcode = 'unique_violation';
  end if;
  return v;
end;
$function$
;
