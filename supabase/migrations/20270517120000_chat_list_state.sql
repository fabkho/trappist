set lock_timeout = '3s';

-- Chat list state, part 1 (docs/plans/chat-list-and-communities.md, L3/L4, M-B): a member's per-chat pin and her
-- own hide of a 1:1 chat. One row per member and conversation, only while pinned or hidden (no all-null rows).
-- Reads come from inbox() and inbox_summary() (part 2); writes go through the three RPCs, no direct table grant.
create table public.conversation_states (
  member_id uuid not null references public.profiles(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  pinned_at timestamp with time zone,
  hidden_at timestamp with time zone,
  constraint conversation_states_pkey primary key (member_id, conversation_id),
  constraint conversation_states_not_empty check (pinned_at is not null or hidden_at is not null)
);

create index conversation_states_conversation_idx on public.conversation_states (conversation_id);

alter table public.conversation_states enable row level security;

revoke all on table public.conversation_states from public, anon, authenticated;

-- Pin (or unpin) a chat for the caller: 1:1 chats (departed read-only ones included) and active groups/communities.
-- Pinning leaves hidden_at alone; unpinning deletes the row once both times are null. Announces conversation.state
-- on the caller's own topic for her other devices.
create or replace function public.set_conversation_pin(p_conversation uuid, p_pinned boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_kind text;
  v_pinned boolean;
  v_hidden boolean;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if public.profile_hidden(v_uid) then
    raise exception 'group_member_hidden' using errcode = 'check_violation';
  end if;

  select c.kind into v_kind from public.conversations c where c.id = p_conversation;
  if v_kind = 'group' then
    if not public.group_member_active(p_conversation, v_uid) then
      raise exception 'group_unavailable' using errcode = 'check_violation';
    end if;
  elsif not public.conversation_party(p_conversation) then
    raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
  end if;

  if coalesce(p_pinned, false) then
    insert into public.conversation_states (member_id, conversation_id, pinned_at)
    values (v_uid, p_conversation, now())
    on conflict (member_id, conversation_id) do update
      set pinned_at = excluded.pinned_at;
  else
    delete from public.conversation_states s
     where s.member_id = v_uid and s.conversation_id = p_conversation
       and s.hidden_at is null;
    update public.conversation_states s
       set pinned_at = null
     where s.member_id = v_uid and s.conversation_id = p_conversation;
  end if;

  select exists (select 1 from public.conversation_states s
                  where s.member_id = v_uid and s.conversation_id = p_conversation and s.pinned_at is not null),
         exists (select 1 from public.conversation_states s
                  where s.member_id = v_uid and s.conversation_id = p_conversation and s.hidden_at is not null)
    into v_pinned, v_hidden;
  perform realtime.send(
    jsonb_build_object('conversation_id', p_conversation, 'pinned', v_pinned, 'hidden', v_hidden),
    'conversation.state', public.member_topic(v_uid), true);
end;
$$;

revoke all on function public.set_conversation_pin(uuid, boolean) from public, anon;
grant execute on function public.set_conversation_pin(uuid, boolean) to authenticated;

-- Hide a 1:1 chat for the caller only (a group is left, not hidden). Never touches message receipts. Hiding again
-- moves hidden_at to now() so a message that brought the row back is hidden again. Announces conversation.state.
create or replace function public.hide_conversation(p_conversation uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_kind text;
  v_pinned boolean;
  v_hidden boolean;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if public.profile_hidden(v_uid) then
    raise exception 'group_member_hidden' using errcode = 'check_violation';
  end if;

  select c.kind into v_kind from public.conversations c where c.id = p_conversation;
  if v_kind = 'group' then
    if not public.group_member_active(p_conversation, v_uid) then
      raise exception 'group_unavailable' using errcode = 'check_violation';
    end if;
    raise exception 'group_leave_required' using errcode = 'check_violation';
  elsif not public.conversation_party(p_conversation) then
    raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
  end if;

  insert into public.conversation_states (member_id, conversation_id, hidden_at)
  values (v_uid, p_conversation, now())
  on conflict (member_id, conversation_id) do update
    set hidden_at = excluded.hidden_at;

  select exists (select 1 from public.conversation_states s
                  where s.member_id = v_uid and s.conversation_id = p_conversation and s.pinned_at is not null),
         exists (select 1 from public.conversation_states s
                  where s.member_id = v_uid and s.conversation_id = p_conversation and s.hidden_at is not null)
    into v_pinned, v_hidden;
  perform realtime.send(
    jsonb_build_object('conversation_id', p_conversation, 'pinned', v_pinned, 'hidden', v_hidden),
    'conversation.state', public.member_topic(v_uid), true);
end;
$$;

revoke all on function public.hide_conversation(uuid) from public, anon;
grant execute on function public.hide_conversation(uuid) to authenticated;

-- Bring a hidden 1:1 chat back for the caller; keeps a pin and deletes the row once both times are null.
-- Announces conversation.state.
create or replace function public.unhide_conversation(p_conversation uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_kind text;
  v_pinned boolean;
  v_hidden boolean;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if public.profile_hidden(v_uid) then
    raise exception 'group_member_hidden' using errcode = 'check_violation';
  end if;

  select c.kind into v_kind from public.conversations c where c.id = p_conversation;
  if v_kind = 'group' then
    if not public.group_member_active(p_conversation, v_uid) then
      raise exception 'group_unavailable' using errcode = 'check_violation';
    end if;
    raise exception 'group_leave_required' using errcode = 'check_violation';
  elsif not public.conversation_party(p_conversation) then
    raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
  end if;

  delete from public.conversation_states s
   where s.member_id = v_uid and s.conversation_id = p_conversation
     and s.pinned_at is null;
  update public.conversation_states s
     set hidden_at = null
   where s.member_id = v_uid and s.conversation_id = p_conversation;

  select exists (select 1 from public.conversation_states s
                  where s.member_id = v_uid and s.conversation_id = p_conversation and s.pinned_at is not null),
         exists (select 1 from public.conversation_states s
                  where s.member_id = v_uid and s.conversation_id = p_conversation and s.hidden_at is not null)
    into v_pinned, v_hidden;
  perform realtime.send(
    jsonb_build_object('conversation_id', p_conversation, 'pinned', v_pinned, 'hidden', v_hidden),
    'conversation.state', public.member_topic(v_uid), true);
end;
$$;

revoke all on function public.unhide_conversation(uuid) from public, anon;
grant execute on function public.unhide_conversation(uuid) to authenticated;
