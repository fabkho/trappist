-- Blocking a member (spec 4.4, §5; #19).
--
-- A member blocks another: from then on the two do not exist for each other,
-- in both directions, whoever blocked whom. The block joins the one visibility
-- rule, visible_between(viewer, member), so every read path follows at once:
-- the gate policies on profiles, books and profile_weekends, map_members(),
-- member_profile(), request_connection(), the inbox, conversations and
-- messages (conversation_party), sending (post_message, refused with the
-- neutral message_conversation_unavailable) and mark_read.
--
-- Never revealed to the member who was blocked. For her, the blocker looks like
-- a member who is gone: not on the map, no profile sheet, no request, no
-- conversation, nothing sent arrives. She cannot read the table (only the
-- blocker reads her own rows), no function she may call says "blocked", and no
-- realtime event reaches her when it happens or is undone.
--
--   block_member(id)    blocks her; idempotent. Pending requests between the two
--                       are deleted (withdrawn on both sides); an accepted pair
--                       keeps its connection and conversation, inert and hidden
--                       from both inboxes while the block stands.
--   unblock_member(id)  lifts the caller's own block; idempotent. Everything that
--                       was kept (connection, conversation, history) is visible
--                       again, unless the other member blocks her too.
--   my_blocks()         whom she has blocked, for the settings list.

-- ---------------------------------------------------------------- the table

create table public.blocks (
  blocker_id uuid not null references public.profiles on delete cascade,
  blocked_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint blocks_not_self check (blocker_id <> blocked_id)
);

comment on table public.blocks is
  'blocker_id blocked blocked_id (spec 4.4, #19). Either direction makes the two invisible to each other '
  '(visible_between). Read by the blocker only (her own rows); written only by block_member/unblock_member. '
  'Never readable by the member who was blocked.';

-- visible_between() looks a pair up from either side.
create index blocks_blocked_idx on public.blocks (blocked_id);

alter table public.blocks enable row level security;

-- Supabase's defaults hand a new table to everyone. The blocker may read her
-- own rows; nobody writes except through the functions, and no member ever
-- sees a row naming her as the blocked one (no policy for that side).
revoke all on public.blocks from anon, authenticated;
grant select on public.blocks to authenticated;

create policy blocks_select_own on public.blocks
  for select to authenticated using (blocker_id = (select auth.uid()));

-- ------------------------------------------------------------ the one rule

-- Whether there is a block between the two, either way. The database's own
-- question: a member who could ask it about herself and someone else would
-- learn that she was blocked, so nobody but the database may call it.
create or replace function public.blocked_between(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select exists (
    select 1 from public.blocks b
     where (b.blocker_id = p_a and b.blocked_id = p_b)
        or (b.blocker_id = p_b and b.blocked_id = p_a)
  );
$$;

comment on function public.blocked_between(uuid, uuid) is
  'Whether either member blocked the other. Not callable by members: asked about herself it would reveal a '
  'block. visible_between() asks it; members only ever see its effect (the other one is not there).';

revoke all on function public.blocked_between(uuid, uuid) from public, anon, authenticated;

create or replace function public.visible_between(p_viewer uuid, p_member uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  -- The one rule: both profiles complete (spec 4.1 U5) and no block between the
  -- two, in either direction (#19). Symmetric in the block, so a blocked member
  -- sees the blocker exactly as the blocker sees her: not at all.
  select public.profile_is_complete(p_viewer)
     and public.profile_is_complete(p_member)
     and not public.blocked_between(p_viewer, p_member);
$$;

comment on function public.visible_between(uuid, uuid) is
  'Whether p_viewer may see p_member as a member: both profiles complete (spec 4.1 U5) and no block between '
  'them either way (#19). The one place the rule is decided. Not callable by members (nobody may ask about a '
  'pair she is not part of): they ask member_visible(id), its caller-side form.';

revoke all on function public.visible_between(uuid, uuid) from public, anon, authenticated;

comment on function public.member_visible(uuid) is
  'Whether the caller may see member p_id as a member: visible_between(caller, p_id), i.e. both profiles '
  'complete (spec 4.1 U5) and no block either way (#19). True for herself once she is complete. '
  'Takes no viewer argument on purpose: nobody can ask it about a pair she is not part of.';

-- --------------------------------------------------- connections, both ways

-- The two parties may read their row's id, parties and date directly; across a
-- block neither does any more. member_visible() rather than blocked_between():
-- its answer for a blocker is the same as for a member who is gone, so the
-- policy tells the blocked one nothing the map has not.
drop policy connections_select_parties on public.connections;
create policy connections_select_parties on public.connections
  for select to authenticated
  using (
    (addressee_id = (select auth.uid())
     or (requester_id = (select auth.uid()) and withdrawn_at is null))
    and public.member_visible(case when requester_id = (select auth.uid()) then addressee_id else requester_id end)
  );

-- What she has with a member she cannot see is nothing she can act on: `none`
-- across a block, both ways, like for a member who is gone.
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

  if not public.blocked_between(v_uid, p_other) then
    select * into v_row from public.connections c
     where least(c.requester_id, c.addressee_id) = least(v_uid, p_other)
       and greatest(c.requester_id, c.addressee_id) = greatest(v_uid, p_other);
  end if;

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
  'requested to the member who asked and as none to the member who declined; across a block (#19), either '
  'way, it is none. Always exactly one row.';

-- Answering or withdrawing across a block: the pending rows are gone (block_member
-- deletes them), and nothing else is pending between the two, so the functions
-- need no change; their "not found" already reads like a request that ended.

-- ------------------------------------------------------- inbox.changed, quiet

-- As before (20261110140000), plus: nobody hears about a pair with a block
-- between it. Rows only change across a block when block_member() removes
-- the pending requests (or an account is deleted); the blocked member must
-- not learn of the block from an event arriving at that moment, and the
-- blocker is told by block_member() itself.
create or replace function public.connections_broadcast_inbox()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_old public.connections;
  v_new public.connections;
  v_member uuid;
  v_other uuid;
  v_before text;
  v_after text;
begin
  if tg_op <> 'INSERT' then v_old := old; end if;
  if tg_op <> 'DELETE' then v_new := new; end if;

  for v_member in
    select distinct m from unnest(array[v_old.requester_id, v_old.addressee_id,
                                        v_new.requester_id, v_new.addressee_id]) as m
     where m is not null
  loop
    v_other := coalesce(public.connection_other(v_new, v_member), public.connection_other(v_old, v_member));
    if public.blocked_between(v_member, v_other) then
      continue;
    end if;
    v_before := public.connection_view(v_old, v_member);
    v_after := public.connection_view(v_new, v_member);
    -- A new id for the same state (a declined request asked again) is news too:
    -- the id is what she acts on.
    if v_before is distinct from v_after
       or (v_after <> 'none' and v_old.id is distinct from v_new.id) then
      perform realtime.send(
        jsonb_build_object('member_id', v_other, 'state', v_after),
        'inbox.changed', public.member_topic(v_member), true);
    end if;
  end loop;
  return null;
end;
$$;

revoke all on function public.connections_broadcast_inbox() from public, anon, authenticated;

-- ------------------------------------------------------------ block_member

create or replace function public.block_member(p_member uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_member is null or p_member = v_uid then
    raise exception 'block_self' using errcode = 'check_violation';
  end if;
  -- Any member who exists, whether or not the caller can see her: refusing a
  -- member who blocked her first would tell her so.
  if not exists (select 1 from public.profiles where id = p_member) then
    raise exception 'block_member_unavailable' using errcode = 'check_violation';
  end if;

  -- The same pair lock as request_connection(), so a request cannot slip in
  -- between the block and the clean-up below.
  perform pg_advisory_xact_lock(hashtextextended(
    'connection_pair:' || least(v_uid, p_member)::text || greatest(v_uid, p_member)::text, 0));

  insert into public.blocks (blocker_id, blocked_id)
  values (v_uid, p_member)
  on conflict do nothing;

  -- Pending requests between the two end here, whoever asked: withdrawn on both
  -- sides, so unblocking later starts from nothing (either may ask again). An
  -- accepted pair stays connected; its conversation is kept, inert and hidden
  -- while the block stands. A declined row stays declined (no asking again).
  -- The trigger stays quiet about it (a block is between them now).
  delete from public.connections c
   where c.status = 'pending'
     and least(c.requester_id, c.addressee_id) = least(v_uid, p_member)
     and greatest(c.requester_id, c.addressee_id) = greatest(v_uid, p_member);

  -- Her own devices: the member is gone from her inbox and her map.
  perform realtime.send(jsonb_build_object('member_id', p_member, 'state', 'none'),
                        'inbox.changed', public.member_topic(v_uid), true);
end;
$$;

comment on function public.block_member(uuid) is
  'The caller blocks p_member (#19); idempotent. From now on the two cannot see or reach each other, either '
  'way (visible_between). Pending requests between them are deleted; an accepted connection and its '
  'conversation are kept but hidden from both until unblock_member. Tells her own devices (inbox.changed '
  'none), nobody else. Raises block_self, block_member_unavailable (no such member), not_signed_in.';

revoke all on function public.block_member(uuid) from public, anon;
grant execute on function public.block_member(uuid) to authenticated;

-- ---------------------------------------------------------- unblock_member

create or replace function public.unblock_member(p_member uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_state text;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  delete from public.blocks where blocker_id = v_uid and blocked_id = p_member;
  if not found then
    return;
  end if;

  -- Her own devices learn where she now stands (connected again, or none, or
  -- still none when the other member blocks her too). The other member hears
  -- nothing: she never heard of the block either.
  select s.state into v_state from public.connection_state(p_member) s;
  perform realtime.send(jsonb_build_object('member_id', p_member, 'state', v_state),
                        'inbox.changed', public.member_topic(v_uid), true);
end;
$$;

comment on function public.unblock_member(uuid) is
  'The caller lifts her block of p_member (#19); idempotent. A kept connection and conversation are visible '
  'again (unless p_member blocks her too); requests withdrawn by the block stay withdrawn. Tells her own '
  'devices (inbox.changed), nobody else. Raises not_signed_in.';

revoke all on function public.unblock_member(uuid) from public, anon;
grant execute on function public.unblock_member(uuid) to authenticated;

-- --------------------------------------------------------------- my_blocks

create or replace function public.my_blocks()
returns table (
  member_id   uuid,
  name        text,
  avatar_path text,
  updated_at  timestamptz,
  blocked_at  timestamptz
)
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  -- Read past the gate: she cannot see these members anywhere else, which is
  -- the point, but she needs to recognise them to unblock one.
  select p.id, p.name, p.avatar_path, p.updated_at, b.created_at
    from public.blocks b
    join public.profiles p on p.id = b.blocked_id
   where b.blocker_id = auth.uid()
   order by b.created_at desc, p.id;
$$;

comment on function public.my_blocks() is
  'The members the caller has blocked, newest first: member_id, name, avatar_path (+ updated_at as its '
  'version), blocked_at. Never who blocked her.';

revoke all on function public.my_blocks() from public, anon;
grant execute on function public.my_blocks() to authenticated;
