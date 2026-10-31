CREATE OR REPLACE FUNCTION public.weekends_volume_next()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  -- A blank title is no title: the older shapes write '' (tests/support/stack.ts, the seed's rows
  -- before r5). It must not count as a name of its own.
  if new.title is not null and btrim(new.title) = '' then
    new.title := null;
  end if;

  if tg_op = 'UPDATE' and new.volume is null and old.volume is not null
     and new.title is not distinct from old.title then
    -- The number was cleared without a title of its own naming the weekend: it keeps its number.
    new.volume := old.volume;
  end if;

  if new.volume is not null then
    -- A number names the weekend and the title follows it, exactly as it always has — a row that
    -- carries both is not refused, the number wins (the seed, a fixture, a hand-written insert).
    new.title := 'Volume ' || new.volume;
  elsif new.title is null then
    -- Neither: a Volume, as every weekend used to be. The advisory lock keeps two inserts at the same
    -- moment from reading the same maximum (weekends are written by one Orga at a time anyway).
    perform pg_advisory_xact_lock(hashtext('public.weekends.volume'));
    select coalesce(max(w.volume), 0) + 1 into new.volume from public.weekends w;
    new.title := 'Volume ' || new.volume;
  else
    -- A title of its own: the weekend is no Volume and keeps no number.
    new.title := btrim(new.title);
  end if;
  return new;
end;
$function$
;
