-- Messages in the order they were written, always (#16).
--
-- Every list of messages sorts by created_at (the chat, its pages, the inbox's
-- last line, unread up to a time). Within one transaction `now()` stands still,
-- so the accept trigger's "connected" line (dated responded_at = now()) and a
-- message written in the same transaction got the same instant, and the tie
-- fell to the random id. 20261110150000 moved the column default to
-- clock_timestamp(); that alone leaves two gaps, closed here without changing
-- any signature:
--
--   * post_message() (send_message, share_phone) stamps each message itself:
--     the clock, but always after the newest message already in that
--     conversation, one conversation at a time. A message can never tie with,
--     or sort before, one written earlier — the system line included.
--   * mark_read() reads "up to now" by the clock as well: messages written
--     earlier in the same transaction are older than its `now()` no longer,
--     and read_at is never before the message it marks.

create or replace function public.post_message(
  p_conversation uuid, p_kind text, p_body text, p_client_id uuid)
returns public.messages
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.messages;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_client_id is null then
    raise exception 'message_client_id_required' using errcode = 'check_violation';
  end if;

  -- One send at a time per member: the limit cannot be raced past, and two
  -- tries of the same message meet one row rather than a unique violation.
  perform pg_advisory_xact_lock(hashtextextended('message_sender:' || v_uid::text, 0));

  -- Sent already (a retry after a lost answer): the same row, whatever has
  -- happened since. Before any other rule, so a retry never turns into a refusal.
  select * into v_row from public.messages where sender_id = v_uid and client_id = p_client_id;
  if found then
    if v_row.conversation_id <> p_conversation or v_row.kind <> p_kind then
      raise exception 'message_client_id_reused' using errcode = 'unique_violation';
    end if;
    return v_row;
  end if;

  -- No such conversation, not hers, not (or no longer) connected, or the two
  -- cannot see each other: all the same refusal.
  if public.conversation_partner(p_conversation) is null then
    raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
  end if;

  if (select count(*) from public.messages
       where sender_id = v_uid and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'message_rate_limited' using errcode = 'check_violation';
  end if;

  -- One writer per conversation (after the sender lock, always in this order),
  -- so the newest time read here is still the newest when the row goes in.
  perform pg_advisory_xact_lock(hashtextextended('message_conversation:' || p_conversation::text, 0));

  insert into public.messages (conversation_id, sender_id, kind, body, client_id, created_at)
  values (p_conversation, v_uid, p_kind, p_body, p_client_id,
          greatest(clock_timestamp(),
                   (select max(m.created_at) + interval '1 microsecond'
                      from public.messages m where m.conversation_id = p_conversation)))
  returning * into v_row;
  return v_row;
end;
$$;

revoke all on function public.post_message(uuid, text, text, uuid) from public, anon, authenticated;

create or replace function public.mark_read(p_conversation uuid, p_up_to timestamptz default null)
returns integer
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := clock_timestamp();
  v_count integer;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if public.conversation_partner(p_conversation) is null then
    raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
  end if;

  -- The other member's messages only: never her own, never a system line.
  update public.messages
     set read_at = v_now
   where conversation_id = p_conversation
     and sender_id <> v_uid
     and read_at is null
     and created_at <= coalesce(p_up_to, v_now);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

comment on function public.mark_read(uuid, timestamptz) is
  'The caller has read the other member''s messages in p_conversation up to p_up_to (default: now, by the '
  'clock); sets their read_at, never on her own messages. Returns how many were newly read. Raises '
  'message_conversation_unavailable, not_signed_in.';

revoke all on function public.mark_read(uuid, timestamptz) from public, anon;
grant execute on function public.mark_read(uuid, timestamptz) to authenticated;
