-- A DDL that cannot get its lock fails fast instead of queueing members behind it (audit 2026-10-14, #7).
set lock_timeout = '3s';

-- The security advisor's `function_search_path_mutable` (audit 2026-10-14, issue 10).
--
-- Four functions in `public` carry no `search_path` of their own, so they resolve
-- whatever they name against the search_path of the session that calls them — a
-- session with a different path could point an unqualified name at another's
-- object. None of the four is SECURITY DEFINER (so none is a privilege
-- escalation), and none names anything unqualified that is not in `pg_catalog`:
-- an empty path says so, and is what the advisor asks for.
--
--   touch_updated_at      BEFORE UPDATE trigger, `now()` only
--   push_devices_max      returns the number 10
--   weekends_volume_next  BEFORE INSERT/UPDATE trigger on weekends: `max`,
--                         `pg_advisory_xact_lock`, `hashtext`, `public.weekends`
--   reaction_emojis       the six emoji, read by feed_reactions' CHECK
--
-- `alter function` rather than a rebuilt `create or replace`: the bodies stay
-- exactly what the migrations before hold today.

alter function public.touch_updated_at() set search_path = '';
alter function public.push_devices_max() set search_path = '';
alter function public.weekends_volume_next() set search_path = '';
alter function public.reaction_emojis() set search_path = '';
