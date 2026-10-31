CREATE OR REPLACE FUNCTION public.set_autobuy_authors(p_items jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_names text[];
  v_keys text[];
begin
  if v_uid is null or not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or exists (select 1 from jsonb_array_elements(p_items) e where jsonb_typeof(e) <> 'object') then
    raise exception 'autobuy_items_invalid' using errcode = 'check_violation';
  end if;
  if jsonb_array_length(p_items) > 10 then
    raise exception 'autobuy_too_many' using errcode = 'check_violation';
  end if;

  select array_agg(public.matching_author_key(btrim(coalesce(t.item ->> 'name', ''))) order by t.ord)
           filter (where public.matching_author_key(btrim(coalesce(t.item ->> 'name', ''))) is not null),
         array_agg(nullif(t.item ->> 'ol_key', '') order by t.ord) filter (where nullif(t.item ->> 'ol_key', '') is not null)
    into v_names, v_keys
    from jsonb_array_elements(p_items) with ordinality as t(item, ord);

  -- The same author twice: the same Open Library key, or the same name whatever its word order.
  if (select count(distinct k) from unnest(coalesce(v_names, '{}'::text[])) k) <> coalesce(cardinality(v_names), 0)
     or (select count(distinct k) from unnest(coalesce(v_keys, '{}'::text[])) k) <> coalesce(cardinality(v_keys), 0) then
    raise exception 'autobuy_duplicate' using errcode = 'check_violation';
  end if;

  delete from public.autobuy_authors where profile_id = v_uid;

  insert into public.autobuy_authors (profile_id, position, name, ol_key, top_work)
  select v_uid, t.ord::smallint, btrim(coalesce(t.item ->> 'name', '')),
         nullif(t.item ->> 'ol_key', ''), nullif(btrim(coalesce(t.item ->> 'top_work', '')), '')
    from jsonb_array_elements(p_items) with ordinality as t(item, ord);
end;
$function$
;
