-- The Orga and the host have no daily limit on connect requests (r10-request-limit,
-- owner 2026-10-14). Twenty per 24 h stay for every member: they are the spam brake. The two who
-- greet a whole weekend of new members at once are the ones the brake would bind first.
--
-- request_connection() is rebuilt from its latest definition (20261229120000_hidden_admin.sql) with
-- one exemption: an account with role 'admin' or is_host is neither counted nor written to
-- connection_request_log. Every other rule is unchanged — and no member reads a count, so no
-- client-side hint or countdown has to go: `connection_rate_limited` simply cannot arrive for
-- them. A banned account is no exception, but it never gets this far either: member_visible()
-- refuses it as `connection_member_unavailable` (and accounts_host_not_banned keeps a banned
-- account from being the host at all).

comment on table public.connection_request_log is
  'One row per connect request sent by a member, for the 20-per-24-hours limit (spec 7). Pruned to the '
  'last day by request_connection(). An admin or the host is not counted and not written here '
  '(r10-request-limit). Not readable by anyone but the database.';

-- -------------------------------------------------------- request_connection

-- As in 20261229120000_hidden_admin.sql, with the daily limit skipped for an
-- admin or the host.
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
  v_exempt boolean;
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

  -- The Orga and the host: for them there is no day to count. Asked here, after
  -- the pair rules, so nothing is looked up for a request that is refused anyway.
  select (a.role = 'admin' or a.is_host) into v_exempt
    from public.accounts a where a.id = v_uid;

  -- Counted after the pair rules, so a refusal for another reason costs nothing.
  -- An exempt requester is not counted and not logged: the log is the limit's
  -- bookkeeping, and for her there is no limit to record.
  if not coalesce(v_exempt, false) then
    delete from public.connection_request_log
     where requester_id = v_uid and requested_at <= now() - interval '24 hours';
    if (select count(*) from public.connection_request_log where requester_id = v_uid) >= 20 then
      raise exception 'connection_rate_limited' using errcode = 'check_violation';
    end if;
    insert into public.connection_request_log (requester_id) values (v_uid);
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
  'connection_already_requested (also after a hidden decline), connection_incoming_pending, '
  'connection_rate_limited (20 per requester per 24 h; never an admin or the host).';

revoke all on function public.request_connection(uuid) from public, anon;
grant execute on function public.request_connection(uuid) to authenticated;
