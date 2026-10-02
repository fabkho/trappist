-- Connect requests (spec 4.4, §5, §7; #14).
--
-- A connection is one row per pair of members, whichever of the two asked:
-- `requester_id` asked `addressee_id`; the status is pending, accepted or
-- declined. `accepted` is what M3's conversations hang off (connection_state()
-- calls it `connected`): only a connected pair will be able to message.
--
-- Members never write the table. Everything goes through four security-definer
-- functions, which hold the rules:
--
--   request_connection(addressee)   both complete and visible to each other, not
--                                   herself, no pair yet; 20 requests per 24 h.
--   respond_connection(id, accept)  the addressee only, while pending.
--   withdraw_connection(id)         the requester only, while pending (as she
--                                   sees it, see below); the request is gone.
--   connection_state(other)         none | requested | incoming | connected,
--                                   from the caller's side, plus the row's id
--                                   when she has one to act on.
--
-- A decline is never revealed. To the member who asked, a declined request
-- looks exactly like a pending one, forever: connection_state() says
-- `requested`, asking again is refused as "already asked", and withdrawing it
-- works (afterwards she sees `none`, and asking again "works" too — it lands
-- back on the declined row, which stays declined and reaches nobody). The
-- member who declined sees `none` and may ask herself later: that turns the old
-- row into a fresh pending request in her direction. So a pair is never asked
-- twice by the same member after a no, and the no is never seen.

-- ---------------------------------------------------------------- the table

create table public.connections (
  id           uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles on delete cascade,
  addressee_id uuid not null references public.profiles on delete cascade,
  status       text not null default 'pending',
  created_at   timestamptz not null default now(),
  responded_at timestamptz,
  -- Set when the requester withdraws a request that was declined: the decline
  -- stays (she may not ask that member again), she just no longer sees it.
  -- Only ever set on a declined row.
  withdrawn_at timestamptz,
  constraint connections_status_known check (status in ('pending', 'accepted', 'declined')),
  constraint connections_not_self check (requester_id <> addressee_id),
  constraint connections_responded check ((status = 'pending') = (responded_at is null)),
  constraint connections_withdrawn_declined check (withdrawn_at is null or status = 'declined')
);

comment on table public.connections is
  'One row per pair of members (unique regardless of who asked): requester_id asked addressee_id. '
  'Written only by request/respond/withdraw_connection(); read through connection_state(), which never '
  'reveals a decline to the member who asked. accepted = connected, the pair M3''s conversations belong to.';
comment on column public.connections.withdrawn_at is
  'The requester withdrew a request that had been declined. The row stays declined (no asking again); '
  'to her it is gone, as a withdrawn pending request would be.';

-- Unique per unordered pair: Ana→Bea and Bea→Ana are the same pair.
create unique index connections_pair_idx on public.connections
  (least(requester_id, addressee_id), greatest(requester_id, addressee_id));

-- connection_state() and RLS look a member's rows up from either side.
create index connections_requester_idx on public.connections (requester_id);
create index connections_addressee_idx on public.connections (addressee_id);

-- ------------------------------------------------------------------------ RLS

alter table public.connections enable row level security;

-- Supabase's defaults hand a new table to everyone. Nobody but the two members
-- of a pair reads a row, and nobody writes one except through the functions.
revoke all on public.connections from anon, authenticated;

-- What the two parties may read directly: that the row exists, between whom,
-- since when. Not the status: read raw, `declined` would tell the member who
-- asked what connection_state() is there to hide. A select naming `status`
-- (or `*`) is refused on privilege. M3's inbox reads through functions too.
grant select (id, requester_id, addressee_id, created_at) on public.connections to authenticated;

-- A declined request she withdrew is gone for the member who asked, exactly as
-- a withdrawn pending one (deleted) is; for her the row no longer exists.
create policy connections_select_parties on public.connections
  for select to authenticated
  using (
    addressee_id = (select auth.uid())
    or (requester_id = (select auth.uid()) and withdrawn_at is null)
  );

-- ------------------------------------------------------------- the rate limit

-- Every request she sends, kept for a day: the limit counts what was sent, not
-- what is still standing, so withdrawing does not buy new requests.
create table public.connection_request_log (
  requester_id uuid not null references public.profiles on delete cascade,
  requested_at timestamptz not null default now()
);

comment on table public.connection_request_log is
  'One row per connect request sent, for the 20-per-24-hours limit (spec 7). Pruned to the last day by '
  'request_connection(). Not readable by anyone but the database.';

create index connection_request_log_idx on public.connection_request_log (requester_id, requested_at);

alter table public.connection_request_log enable row level security;
revoke all on public.connection_request_log from anon, authenticated;

-- ---------------------------------------------------------- connection_state

-- The state of a row as one member sees it. The single place the decline is
-- hidden; everything else asks this.
create or replace function public.connection_view(c public.connections, p_viewer uuid)
returns text
language sql
immutable
set search_path = public, pg_catalog
as $$
  select case
    when c.id is null then 'none'
    when c.status = 'accepted' then 'connected'
    when c.requester_id = p_viewer then
      case when c.status = 'declined' and c.withdrawn_at is not null then 'none' else 'requested' end
    when c.addressee_id = p_viewer then
      case when c.status = 'pending' then 'incoming' else 'none' end
    else 'none'
  end;
$$;

revoke all on function public.connection_view(public.connections, uuid) from public, anon, authenticated;

create or replace function public.connection_state(p_other uuid)
returns table (state text, connection_id uuid)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.connections;
  v_state text;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  select * into v_row from public.connections c
   where least(c.requester_id, c.addressee_id) = least(v_uid, p_other)
     and greatest(c.requester_id, c.addressee_id) = greatest(v_uid, p_other);

  v_state := public.connection_view(v_row, v_uid);
  state := v_state;
  -- The id only where she has something to do with it: withdraw (requested),
  -- answer (incoming), and M3's conversation (connected). A `none` has none,
  -- or the id of a row she declined would be a clue to it.
  connection_id := case when v_state = 'none' then null else v_row.id end;
  return next;
end;
$$;

comment on function public.connection_state(uuid) is
  'The caller''s connection with p_other, as she sees it: none | requested (she asked, waiting) | incoming '
  '(she was asked, waiting) | connected; connection_id is null for none. A declined request reads as '
  'requested to the member who asked and as none to the member who declined. Always exactly one row.';

revoke all on function public.connection_state(uuid) from public, anon;
grant execute on function public.connection_state(uuid) to authenticated;

-- -------------------------------------------------------- request_connection

create or replace function public.request_connection(p_addressee uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.connections;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_addressee is null or p_addressee = v_uid then
    raise exception 'connection_self' using errcode = 'check_violation';
  end if;
  if not public.profile_is_complete(v_uid) then
    raise exception 'connection_profile_incomplete' using errcode = 'check_violation';
  end if;
  -- Unfinished, gone and (from #19) blocked all read the same: she is not
  -- somebody the caller can see, so not somebody she can ask.
  if not public.member_visible(p_addressee) then
    raise exception 'connection_member_unavailable' using errcode = 'check_violation';
  end if;

  -- One request at a time per member (the limit cannot be raced past) and per
  -- pair (two members asking each other at once meet one row, not a unique
  -- violation). Requester lock first; the pair lock is shared, so no cycle.
  perform pg_advisory_xact_lock(hashtextextended('connection_requester:' || v_uid::text, 0));
  perform pg_advisory_xact_lock(hashtextextended(
    'connection_pair:' || least(v_uid, p_addressee)::text || greatest(v_uid, p_addressee)::text, 0));

  select * into v_row from public.connections c
   where least(c.requester_id, c.addressee_id) = least(v_uid, p_addressee)
     and greatest(c.requester_id, c.addressee_id) = greatest(v_uid, p_addressee)
   for update;

  if found then
    if v_row.status = 'accepted' then
      raise exception 'connection_already_connected' using errcode = 'unique_violation';
    end if;
    if v_row.requester_id = v_uid and (v_row.status = 'pending' or v_row.withdrawn_at is null) then
      -- Pending, or declined while she still sees it as pending: the same refusal.
      raise exception 'connection_already_requested' using errcode = 'unique_violation';
    end if;
    if v_row.addressee_id = v_uid and v_row.status = 'pending' then
      raise exception 'connection_incoming_pending' using errcode = 'unique_violation';
    end if;
  end if;

  -- Counted after the pair rules, so a refusal for another reason costs nothing.
  delete from public.connection_request_log
   where requester_id = v_uid and requested_at <= now() - interval '24 hours';
  if (select count(*) from public.connection_request_log where requester_id = v_uid) >= 20 then
    raise exception 'connection_rate_limited' using errcode = 'check_violation';
  end if;
  insert into public.connection_request_log (requester_id) values (v_uid);

  if v_row.id is null then
    insert into public.connections (requester_id, addressee_id)
    values (v_uid, p_addressee)
    returning id into v_id;
  elsif v_row.requester_id = v_uid then
    -- Her own declined request, which she had withdrawn: asking again lands
    -- back on it. The decline stands and reaches nobody; she sees `requested`,
    -- with a new id and dated now like any fresh request, so nothing she can
    -- read tells this row from one that never was declined.
    update public.connections
       set id = gen_random_uuid(), withdrawn_at = null, created_at = now()
     where id = v_row.id
    returning id into v_id;
  else
    -- She once declined the other member, who now hears from her: the old row
    -- becomes a fresh pending request in her direction (new id, new date).
    update public.connections
       set id = gen_random_uuid(), requester_id = v_uid, addressee_id = p_addressee, status = 'pending',
           created_at = now(), responded_at = null, withdrawn_at = null
     where id = v_row.id
    returning id into v_id;
  end if;

  return v_id;
end;
$$;

comment on function public.request_connection(uuid) is
  'The caller asks p_addressee to connect; returns the connection id. Raises connection_self, '
  'connection_profile_incomplete, connection_member_unavailable, connection_already_connected, '
  'connection_already_requested (also after a hidden decline), connection_incoming_pending, '
  'connection_rate_limited (20 per requester per 24 h).';

revoke all on function public.request_connection(uuid) from public, anon;
grant execute on function public.request_connection(uuid) to authenticated;

-- -------------------------------------------------------- respond_connection

create or replace function public.respond_connection(p_id uuid, p_accept boolean)
returns text
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.connections;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_accept is null then
    raise exception 'connection_answer_required' using errcode = 'check_violation';
  end if;

  select * into v_row from public.connections where id = p_id for update;
  -- Not hers to answer reads the same as not there: the member who asked must
  -- not learn from this that her request was declined.
  if not found or v_row.addressee_id <> v_uid then
    raise exception 'connection_not_found' using errcode = 'no_data_found';
  end if;
  if v_row.status <> 'pending' then
    raise exception 'connection_not_pending' using errcode = 'check_violation';
  end if;

  update public.connections
     set status = case when p_accept then 'accepted' else 'declined' end,
         responded_at = now()
   where id = p_id;

  return case when p_accept then 'connected' else 'none' end;
end;
$$;

comment on function public.respond_connection(uuid, boolean) is
  'The addressee accepts (→ connected) or declines (→ none, and the member who asked keeps seeing requested) '
  'a pending request; returns her new state. Raises connection_not_found for anyone else, '
  'connection_not_pending once answered.';

revoke all on function public.respond_connection(uuid, boolean) from public, anon;
grant execute on function public.respond_connection(uuid, boolean) to authenticated;

-- ------------------------------------------------------- withdraw_connection

create or replace function public.withdraw_connection(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.connections;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  select * into v_row from public.connections where id = p_id for update;
  -- Gone already (withdrawn before, or a declined one she withdrew) reads as
  -- not there, as does a row that is not hers to withdraw.
  if not found or v_row.requester_id <> v_uid or v_row.withdrawn_at is not null then
    raise exception 'connection_not_found' using errcode = 'no_data_found';
  end if;
  if v_row.status = 'accepted' then
    raise exception 'connection_not_pending' using errcode = 'check_violation';
  end if;

  if v_row.status = 'pending' then
    delete from public.connections where id = p_id;
  else
    -- Declined, which to her is still pending: it goes from her view, the
    -- decline stays so she cannot ask again.
    update public.connections set withdrawn_at = now() where id = p_id;
  end if;
end;
$$;

comment on function public.withdraw_connection(uuid) is
  'The requester takes back a request she still sees as pending; afterwards her state is none. '
  'Raises connection_not_found for anyone else, connection_not_pending once accepted.';

revoke all on function public.withdraw_connection(uuid) from public, anon;
grant execute on function public.withdraw_connection(uuid) to authenticated;
