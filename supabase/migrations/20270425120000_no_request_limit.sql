-- A DDL that cannot get its lock fails fast instead of queueing members behind it (audit 2026-10-14, #7).
set lock_timeout = '3s';

-- The daily limit on connect requests is gone, for everybody (owner 2026-10-15,
-- r10-no-request-cap). Twenty per 24 h were the spam brake for members; the Orga
-- and the host were exempted from it one day earlier (20270326130000_request_limit_exempt).
-- The owner dropped the brake altogether: a member writes to fifty women after a weekend
-- if she wants to, and nothing in the database counts her.
--
-- request_connection() is rebuilt from its latest definition (20270326130000_request_limit_exempt.sql)
-- with the counting and the exemption taken out; every other rule is unchanged. The
-- connection_request_log table stays where it is, unwritten and unread: it is no longer the
-- bookkeeping of anything, and dropping it would destroy the rows a live database still holds
-- for the last day. Its comment says so now.
--
-- Nothing reads a count (no client hint, no countdown), so no member-visible copy goes with
-- the limit but the sentence for `connection_rate_limited`, which no function raises any more.

comment on table public.connection_request_log is
  'One row per connect request sent, written while the 20-per-24-hours limit existed (spec 7). '
  'The limit was dropped on 2026-10-15 (r10-no-request-cap): nothing writes or reads this table '
  'any more, it is kept rather than dropped so no existing row is destroyed. Not readable by '
  'anyone but the database.';

-- -------------------------------------------------------- request_connection

-- As in 20270326130000_request_limit_exempt.sql, without the daily limit: a member may
-- ask as many members in a day as she likes.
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
  -- Her request would land in an inbox whose sender cannot be opened.
  if public.profile_hidden(v_uid) then
    raise exception 'connection_requester_hidden' using errcode = 'check_violation';
  end if;
  -- Unfinished, gone, blocked and hidden all read the same: she is not
  -- somebody the caller can see, so not somebody she can ask.
  if not public.member_visible(p_addressee) then
    raise exception 'connection_member_unavailable' using errcode = 'check_violation';
  end if;

  -- One request at a time per member, and per pair (two members asking each
  -- other at once meet one row, not a unique violation). Requester lock first;
  -- the pair lock is shared, so no cycle.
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
  'connection_profile_incomplete, connection_requester_hidden (she hid her profile), '
  'connection_member_unavailable (also: p_addressee hid hers), connection_already_connected, '
  'connection_already_requested (also after a hidden decline) and connection_incoming_pending. '
  'No daily limit (r10-no-request-cap).';

revoke all on function public.request_connection(uuid) from public, anon;
grant execute on function public.request_connection(uuid) to authenticated;
