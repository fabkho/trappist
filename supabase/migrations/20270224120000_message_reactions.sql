-- Reactions on messages (owner's decision, test round 2; docs/parity.md "Chat",
-- "Reactions"): a fixed set of six emoji, one per member and message. Picking
-- another replaces hers, picking the same again takes it back. Live to both
-- members over their private channels (`message.reaction`); never a push.
--
-- Written straight into the table by the member herself, under RLS: only the
-- two members of a conversation read its reactions (conversation_party, so
-- blocks and bans end it as they end the messages), and only one who may
-- still write into it (conversation_partner: not blocked, not banned, nobody
-- departed) adds, changes or takes back her own, on a message that is not a
-- system line. A reaction goes with its message and with her account.

create table public.message_reactions (
  message_id uuid not null references public.messages on delete cascade,
  account_id uuid not null references public.accounts on delete cascade,
  emoji      text not null,
  created_at timestamptz not null default now(),
  primary key (message_id, account_id),
  constraint message_reactions_emoji_known check (emoji in ('❤️', '😂', '😮', '😢', '🔥', '📚'))
);

comment on table public.message_reactions is
  'One reaction per member and message (❤️ 😂 😮 😢 🔥 📚). Read by the two members of the conversation '
  '(message_reaction_visible), written by the member herself while she may write into it '
  '(message_reaction_allowed). Broadcast as message.reaction to both; no push.';

-- Her reactions, for the export and the account deletion's cascade.
create index message_reactions_account_idx on public.message_reactions (account_id);

-- ------------------------------------------------------------------ rules

create or replace function public.message_reaction_visible(p_message uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select exists (select 1 from public.messages m
                  where m.id = p_message and public.conversation_party(m.conversation_id));
$$;

comment on function public.message_reaction_visible(uuid) is
  'Whether the caller may read the reactions on message p_message: she may read its conversation '
  '(conversation_party).';

revoke all on function public.message_reaction_visible(uuid) from public, anon;
grant execute on function public.message_reaction_visible(uuid) to authenticated;

create or replace function public.message_reaction_allowed(p_message uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select exists (select 1 from public.messages m
                  where m.id = p_message
                    and m.kind <> 'system'
                    and public.conversation_partner(m.conversation_id) is not null);
$$;

comment on function public.message_reaction_allowed(uuid) is
  'Whether the caller may react to message p_message: not a system line, in a conversation she may write '
  'into (conversation_partner: a party, not blocked either way, not banned, nobody departed).';

revoke all on function public.message_reaction_allowed(uuid) from public, anon;
grant execute on function public.message_reaction_allowed(uuid) to authenticated;

alter table public.message_reactions enable row level security;

revoke all on public.message_reactions from anon, authenticated;
grant select, insert, update, delete on public.message_reactions to authenticated;
-- created_at is the database's.
revoke insert, update on public.message_reactions from authenticated;
grant insert (message_id, account_id, emoji), update (message_id, account_id, emoji) on public.message_reactions to authenticated;

create policy message_reactions_select_parties on public.message_reactions
  for select to authenticated using (public.message_reaction_visible(message_id));

create policy message_reactions_insert_own on public.message_reactions
  for insert to authenticated
  with check (account_id = auth.uid() and public.message_reaction_allowed(message_id));

create policy message_reactions_update_own on public.message_reactions
  for update to authenticated
  using (account_id = auth.uid() and public.message_reaction_allowed(message_id))
  with check (account_id = auth.uid() and public.message_reaction_allowed(message_id));

create policy message_reactions_delete_own on public.message_reactions
  for delete to authenticated
  using (account_id = auth.uid() and public.message_reaction_allowed(message_id));

-- A changed reaction is a new moment.
create or replace function public.message_reactions_touch()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
begin
  new.created_at := now();
  return new;
end;
$$;

revoke all on function public.message_reactions_touch() from public, anon, authenticated;

create trigger message_reactions_touch
  before update on public.message_reactions
  for each row when (old.emoji is distinct from new.emoji)
  execute function public.message_reactions_touch();

-- ------------------------------------------------------------------ live

-- message.reaction to both members' private channels (as message.new): which
-- message, whose, and the emoji (null once she took it back). Not across a
-- block. No push event: a reaction never notifies.
create or replace function public.message_reactions_broadcast()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  r public.message_reactions := coalesce(new, old);
  v public.conversations;
  v_payload jsonb;
begin
  select c.* into v
    from public.messages m
    join public.conversations c on c.id = m.conversation_id
   where m.id = r.message_id;
  if v.id is null then
    return null;
  end if;
  if v.member_a is not null and v.member_b is not null and public.blocked_between(v.member_a, v.member_b) then
    return null;
  end if;
  v_payload := jsonb_build_object(
    'message_id', r.message_id,
    'conversation_id', v.id,
    'account_id', r.account_id,
    'emoji', case when tg_op = 'DELETE' then null else r.emoji end,
    'created_at', case when tg_op = 'DELETE' then now() else r.created_at end);
  if v.member_a is not null then
    perform realtime.send(v_payload, 'message.reaction', public.member_topic(v.member_a), true);
  end if;
  if v.member_b is not null then
    perform realtime.send(v_payload, 'message.reaction', public.member_topic(v.member_b), true);
  end if;
  return null;
end;
$$;

revoke all on function public.message_reactions_broadcast() from public, anon, authenticated;

create trigger message_reactions_broadcast
  after insert or update or delete on public.message_reactions
  for each row execute function public.message_reactions_broadcast();

-- ------------------------------------------------------------- the export

-- As in 20270202120000_matching.sql, plus her reactions: each with the message
-- it is on (its conversation and time, so she can find it) and the emoji.
create or replace function public.export_my_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  return jsonb_build_object(
    'format', 'trappist-export-1',
    'exported_at', now(),

    'account', (
      select jsonb_build_object(
               'id', a.id,
               'email', u.email,
               'role', a.role,
               'is_host', a.is_host,
               'hidden', a.hidden,
               'in_suggestions', a.in_suggestions,
               'created_at', a.created_at,
               'terms_accepted_at', a.terms_accepted_at,
               'invite', case when i.id is null then null
                              else jsonb_build_object('code', i.code, 'label', i.label) end)
        from public.accounts a
        join auth.users u on u.id = a.id
        left join public.invite_codes i on i.id = a.invite_code_id
       where a.id = v_uid),

    'profile', (
      select jsonb_build_object(
               'name', p.name, 'birth_date', p.birth_date, 'city', p.city, 'lat', p.lat, 'lng', p.lng,
               'genres', coalesce(to_jsonb(p.genres), '[]'::jsonb), 'genre_other', p.genre_other,
               'bio', p.bio, 'avatar_path', p.avatar_path, 'wizard_step', p.wizard_step,
               'top_screens', coalesce(to_jsonb(p.top_screens), '[]'::jsonb),
               'top_screen_covers', coalesce(to_jsonb(public.screen_covers(p.top_screens)), '[]'::jsonb),
               'reading_language', p.reading_language,
               'drinks', coalesce(to_jsonb(p.drinks), '[]'::jsonb), 'drink_other', p.drink_other,
               'emojis', coalesce(to_jsonb(p.emojis), '[]'::jsonb),
               'hobbies', coalesce(to_jsonb(p.hobbies), '[]'::jsonb), 'hobby_other', p.hobby_other,
               'completed_at', p.completed_at, 'created_at', p.created_at, 'updated_at', p.updated_at)
        from public.profiles p
       where p.id = v_uid),

    'books', coalesce((
      select jsonb_agg(jsonb_build_object(
               'kind', b.kind, 'position', b.position, 'title', b.title, 'author', b.author, 'cover', b.cover,
               'created_at', b.created_at, 'updated_at', b.updated_at)
             order by b.kind desc, b.position)
        from public.books b
       where b.profile_id = v_uid), '[]'::jsonb),

    'weekends', coalesce((
      select jsonb_agg(jsonb_build_object(
               'title', w.title, 'starts_on', w.starts_on, 'ends_on', w.ends_on, 'location', w.location)
             order by w.starts_on desc, w.title)
        from public.profile_weekends pw
        join public.weekends w on w.id = pw.weekend_id
       where pw.profile_id = v_uid), '[]'::jsonb),

    'connections', coalesce((
      select jsonb_agg(jsonb_build_object(
               'member_id', o.id, 'member_name', o.name, 'state', s.state,
               'requested_by_me', c.requester_id = v_uid,
               'created_at', c.created_at, 'responded_at', c.responded_at)
             order by c.created_at desc, c.id)
        from public.connections c
        join public.profiles o on o.id = public.connection_other(c, v_uid)
        cross join lateral (
          select case when c.status = 'declined' and c.addressee_id = v_uid then 'declined'
                      else public.connection_view(c, v_uid) end as state) s
       where v_uid in (c.requester_id, c.addressee_id)
         and s.state <> 'none'), '[]'::jsonb),

    'conversations', coalesce((
      select jsonb_agg(jsonb_build_object(
               'conversation_id', v.id,
               'member_id', o.id,
               'member_name', o.name,
               'created_at', v.created_at,
               'messages', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'from_me', m.sender_id is not distinct from v_uid,
                          'kind', m.kind,
                          'body', case when m.kind = 'phone_share' and m.sender_id is distinct from v_uid
                                       then null else m.body end,
                          'media', case when m.kind = 'media' then jsonb_build_object(
                                     'kind', m.media_kind, 'path', m.media_path,
                                     'width', m.media_width, 'height', m.media_height) end,
                          'created_at', m.created_at,
                          'read_at', m.read_at)
                        order by m.created_at, m.id)
                   from public.messages m
                  where m.conversation_id = v.id), '[]'::jsonb))
             order by v.last_message_at desc, v.id)
        from public.conversations v
        left join public.profiles o
          on o.id = case when v.member_a = v_uid then v.member_b else v.member_a end
       where v_uid in (v.member_a, v.member_b)), '[]'::jsonb),

    'reactions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'conversation_id', m.conversation_id,
               'message_created_at', m.created_at,
               'message_from_me', m.sender_id is not distinct from v_uid,
               'emoji', r.emoji,
               'created_at', r.created_at)
             order by r.created_at, r.message_id)
        from public.message_reactions r
        join public.messages m on m.id = r.message_id
       where r.account_id = v_uid), '[]'::jsonb),

    'phone', (select ph.phone from public.member_phones ph where ph.profile_id = v_uid),

    'handles', (select jsonb_build_object('instagram', h.instagram, 'goodreads', h.goodreads,
                                          'updated_at', h.updated_at)
                  from public.profile_handles h where h.profile_id = v_uid),

    'blocks', coalesce((
      select jsonb_agg(jsonb_build_object('member_id', o.id, 'member_name', o.name, 'created_at', b.created_at)
             order by b.created_at desc, o.id)
        from public.blocks b
        join public.profiles o on o.id = b.blocked_id
       where b.blocker_id = v_uid), '[]'::jsonb),

    'notification_prefs', (
      select jsonb_build_object('requests', n.requests, 'messages', n.messages, 'accepts', n.accepts,
                                'updated_at', n.updated_at)
        from public.get_notification_prefs() n),

    'push_devices', coalesce((
      select jsonb_agg(jsonb_build_object('created_at', s.created_at, 'user_agent', s.user_agent,
                                          'last_used_at', s.last_used_at)
             order by s.created_at, s.id)
        from public.push_subscriptions s
       where s.profile_id = v_uid), '[]'::jsonb)
  );
end;
$$;

comment on function public.export_my_data() is
  'Everything the database holds about the caller as one JSON document (#21, format trappist-export-1): '
  'account (email, role, is_host, hidden, in_suggestions, consent, invite used), profile (her birth_date and the "Mehr über dich" fields included, top_screen_covers: the poster path of each top_screens title or null), books (top, hate, sub; with the path of each cover in covers), '
  'weekends, connections (with the other member''s name; a request of hers that was declined reads '
  'requested), conversations with all their messages (a number another member shared is left out; a picture as its '
  'kind, its path in chat-media and its size, never the bytes), her reactions (the emoji and the message they are on: '
  'its conversation and time), her '
  'phone, her Instagram and Goodreads/READO (handles), her blocks, notification settings, the devices she gets push notifications on (added, last '
  'confirmed, browser; never the address or keys). Never another member''s private data (no date of birth, '
  'no number), never reports. Raises not_signed_in.';
