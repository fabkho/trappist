-- Reporting (#20):
--   supabase test db
--
-- As real members: a member reports another with a known reason, an optional
-- note and optionally their conversation; the report is written, but she
-- cannot read it back, the reported member never learns of it (no row, no
-- event), and only an admin reads reports (the table and admin_reports()).
-- At most five reports per member per day. Counts are of named rows only.
--
-- G8 (D7): a member reports one message of a group: the report carries the words as an excerpt and nothing else of the
-- group; 1:1 messages stay unreportable; five a day shared with the other reports; the Orga hides and shows the message
-- (logged), the others read a blank line with hidden_at, its author reads hers.

begin;
select plan(87);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('REPORTS', 'report tests', 50);

create or replace function tests.signup(p_email text, p_meta jsonb)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          p_email, '{"terms_accepted":true}'::jsonb || p_meta, now(), now(), now());
  return v_id;
end;
$$;

create or replace function tests.act_as(p_id uuid)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
  set local role authenticated;
end;
$$;

insert into public.weekends (id, title, starts_on, ends_on, location)
  values ('4e904e90-0000-4000-8000-000000000001', 'Meldewochenende', '2026-05-01', '2026-05-03', 'Eifel');

create or replace function tests.member(p_name text)
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  v_id := tests.signup(lower(p_name) || '-' || gen_random_uuid() || '@example.com',
                       jsonb_build_object('name', p_name, 'invite_code', 'REPORTS'));
  update public.profiles
     set birth_date = '1985-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik']
   where id = v_id;
  insert into public.profile_weekends (profile_id, weekend_id)
    values (v_id, '4e904e90-0000-4000-8000-000000000001');
  insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Emma');
  update public.profiles set completed_at = now() where id = v_id;
  return v_id;
end;
$$;

select tests.member('Ana')  as ana_id \gset
select tests.member('Bea')  as bea_id \gset
select tests.member('Cleo') as cleo_id \gset
select tests.member('Rita') as rita_id \gset
select tests.member('Olga') as olga_id \gset
-- Olga organises: made admin the way the README says, without a JWT.
update public.accounts set role = 'admin' where id = :'olga_id';
grant usage on schema tests to authenticated;

-- Ana and Bea are connected; Bea and Cleo too.
insert into public.connections (requester_id, addressee_id, status, responded_at)
  values (:'ana_id', :'bea_id', 'accepted', now()), (:'bea_id', :'cleo_id', 'accepted', now());
select v.id as ab_conv from public.conversations v join public.connections c on c.id = v.connection_id
 where c.requester_id = :'ana_id' and c.addressee_id = :'bea_id' \gset
select v.id as bc_conv from public.conversations v join public.connections c on c.id = v.connection_id
 where c.requester_id = :'bea_id' and c.addressee_id = :'cleo_id' \gset

-- ----------------------------------------------------------------- writing

select tests.act_as(:'ana_id');
select throws_ok(
  format($$ insert into public.reports (reporter_id, reported_id, reason) values (%L, %L, 'spam') $$,
         :'ana_id', :'bea_id'),
  '42501', null, 'a member cannot write a report herself');
select ok(not has_function_privilege('anon', 'public.report_member(uuid, text, text, uuid)', 'execute'),
  'a visitor cannot report anybody');

select throws_ok(format($$ select public.report_member(%L, 'spam') $$, :'ana_id'),
  '23514', 'report_self', 'nobody reports herself');
select throws_ok(format($$ select public.report_member(%L, 'langweilig') $$, :'bea_id'),
  '23514', 'report_reason_invalid', 'a reason must be one of the keys');
select throws_ok(format($$ select public.report_member(%L, null) $$, :'bea_id'),
  '23514', 'report_reason_invalid', 'and there must be one');
select throws_ok(format($$ select public.report_member(%L, 'sonstiges', %L) $$, :'bea_id', repeat('x', 1001)),
  '23514', 'report_note_too_long', 'a note of more than 1000 characters is refused');
select throws_ok(format($$ select public.report_member(%L, 'spam') $$, gen_random_uuid()),
  '23514', 'report_member_unavailable', 'nobody who does not exist');
select throws_ok(format($$ select public.report_member(%L, 'belaestigung', null, %L) $$, :'bea_id', :'bc_conv'),
  '23514', 'report_conversation_invalid', 'a conversation she is not part of cannot be attached');
select throws_ok(format($$ select public.report_member(%L, 'belaestigung', null, %L) $$, :'cleo_id', :'ab_conv'),
  '23514', 'report_conversation_invalid', 'nor hers with somebody else');

select lives_ok(
  format($$ select public.report_member(%L, 'belaestigung', %L, %L) $$, :'bea_id', '  Sie hört nicht auf.  ', :'ab_conv'),
  'Ana reports Bea, with a note and their conversation');
select lives_ok(format($$ select public.report_member(%L, 'spam', '   ') $$, :'cleo_id'),
  'and Cleo, with a blank note');

select is((select count(*)::int from public.reports where reporter_id = :'ana_id'), 0,
  'she cannot read her reports back');

-- ----------------------------------------------- the reported never learns

select tests.act_as(:'bea_id');
select is((select count(*)::int from public.reports where reported_id = :'bea_id'), 0,
  'Bea reads no report about her');
select throws_ok($$ select * from public.admin_reports() $$, '42501', 'admin_only', 'and cannot ask the queue');
reset role;
select is((select count(*)::int from realtime.messages
            where topic = public.member_topic(:'bea_id') and payload::text like '%' || :'ana_id' || '%'
              and event not in ('inbox.changed', 'message.new')), 0,
  'no event tells her either');

-- A block does not stop a report, either way, and refusing would reveal it.
select tests.act_as(:'cleo_id');
select public.block_member(:'ana_id');
select tests.act_as(:'ana_id');
select lives_ok(format($$ select public.report_member(%L, 'unangemessen') $$, :'cleo_id'),
  'Ana can report Cleo, who blocked her');
select tests.act_as(:'bea_id');
select public.block_member(:'ana_id');
select lives_ok(format($$ select public.report_member(%L, 'fake', null, %L) $$, :'ana_id', :'ab_conv'),
  'and Bea, who just blocked Ana, can report her with their conversation');

-- ------------------------------------------------------------- the admin

select tests.act_as(:'olga_id');
select is((select count(*)::int from public.reports where reporter_id = :'ana_id'), 3,
  'the admin reads the table');
select is(
  (select row(reason, note, conversation_id, reporter_name, reported_name)::text
     from public.admin_reports() where reporter_id = :'ana_id' and reported_id = :'bea_id'),
  row('belaestigung', 'Sie hört nicht auf.', :'ab_conv'::uuid, 'Ana', 'Bea')::text,
  'and the queue: reason, the note trimmed, the conversation, both names');
select is((select note from public.admin_reports() where reporter_id = :'ana_id' and reported_id = :'cleo_id'
             and reason = 'spam'), null, 'a blank note is no note');
reset role;
update public.reports set resolved_at = now() where reporter_id = :'ana_id' and reason = 'spam';
select tests.act_as(:'olga_id');
select ok(not exists (select 1 from public.admin_reports() where reporter_id = :'ana_id' and reason = 'spam'),
  'a resolved report leaves the open queue');
select ok(exists (select 1 from public.admin_reports(true) where reporter_id = :'ana_id' and reason = 'spam'),
  'and is there when asked for resolved ones too');
select ok(not has_table_privilege('authenticated', 'public.reports', 'update'),
  'nobody resolves through the table yet (M5 brings its function)');

-- ---------------------------------------------------------- five a day

select tests.act_as(:'rita_id');
select public.report_member(:'ana_id', 'spam');
select public.report_member(:'bea_id', 'spam');
select public.report_member(:'cleo_id', 'spam');
select public.report_member(:'ana_id', 'sonstiges');
select lives_ok(format($$ select public.report_member(%L, 'fake') $$, :'bea_id'), 'five reports in a day');
select throws_ok(format($$ select public.report_member(%L, 'fake') $$, :'cleo_id'),
  '23514', 'report_rate_limited', 'a sixth is refused');
reset role;
update public.reports set created_at = now() - interval '25 hours' where reporter_id = :'rita_id' and reason = 'spam';
select tests.act_as(:'rita_id');
select lives_ok(format($$ select public.report_member(%L, 'fake') $$, :'cleo_id'),
  'once some are older than a day, she may report again');

-- ------------------------------------------------ a group message (G8, D7)

reset role;
select tests.member('Gita') as gita_id \gset
select tests.member('Hugo') as hugo_id \gset
select tests.member('Ines') as ines_id \gset
select tests.member('Jan')  as jan_id \gset
insert into public.connections (requester_id, addressee_id, status, responded_at)
  values (:'gita_id', :'hugo_id', 'accepted', now()), (:'gita_id', :'ines_id', 'accepted', now());

select tests.act_as(:'gita_id');
select public.create_group('Lesekreis', array[:'hugo_id', :'ines_id']::uuid[], gen_random_uuid()) as grp \gset
select tests.act_as(:'hugo_id');
select (public.send_message(:'grp', 'Das ist unter aller Würde.', gen_random_uuid())).id as hm \gset
select (public.send_message(:'grp', 'Noch eine Zeile.', gen_random_uuid())).id as hm2 \gset
select (public.send_book(:'grp', '{"status":"quote","title":"Emma","author":"Austen","quote":"Ein Satz","quote_page":12}'::jsonb,
                         'Wie schön.', gen_random_uuid())).id as hbook \gset
select tests.act_as(:'ines_id');
select (public.send_message(:'grp', 'Von Ines.', gen_random_uuid())).id as im \gset
reset role;
insert into public.messages (conversation_id, sender_id, kind, body, client_id, media_kind, media_url, media_width, media_height)
  values (:'grp', :'hugo_id', 'media', '', gen_random_uuid(), 'gif', 'https://static.klipy.com/x/y.webp', 200, 200)
  returning id as hgif \gset
select m.id as sys from public.messages m where m.conversation_id = :'grp' and m.kind = 'system' limit 1 \gset
-- A 1:1 message: Bea writes to Ana.
insert into public.messages (conversation_id, sender_id, kind, body, client_id)
  values (:'ab_conv', :'bea_id', 'text', 'Nur wir zwei.', gen_random_uuid())
  returning id as one_to_one \gset

select ok(to_regprocedure('public.report_chat_message(uuid, text, text)') is not null, 'report_chat_message exists');
select ok(not has_function_privilege('anon', 'public.report_chat_message(uuid, text, text)', 'execute'),
  'a visitor cannot report a message');
select ok(not has_function_privilege('anon', 'public.admin_hide_message(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.admin_unhide_message(uuid)', 'execute'),
  'a visitor cannot hide or show a message');

-- only group messages, only what she may report
select tests.act_as(:'ines_id');
select throws_ok(format($$ select public.report_chat_message(%L, 'spam') $$, :'im'),
  '23514', 'report_self', 'nobody reports her own message');
select throws_ok(format($$ select public.report_chat_message(%L, 'spam') $$, :'sys'),
  '23514', 'report_message_unavailable', 'a system line is not reportable');
select throws_ok(format($$ select public.report_chat_message(%L, 'spam') $$, gen_random_uuid()),
  '23514', 'report_message_unavailable', 'nor a message that does not exist');
select throws_ok(format($$ select public.report_chat_message(%L, 'spam') $$, :'one_to_one'),
  '23514', 'report_message_unavailable', 'a 1:1 message cannot be reported as a message');
select tests.act_as(:'ana_id');
select throws_ok(format($$ select public.report_chat_message(%L, 'spam') $$, :'one_to_one'),
  '23514', 'report_message_unavailable', 'not even by the other party of the 1:1 chat (it stays unreportable)');
select tests.act_as(:'jan_id');
select throws_ok(format($$ select public.report_chat_message(%L, 'spam') $$, :'hm'),
  '23514', 'report_message_unavailable', 'a message of a group she is not in is unavailable');
select tests.act_as(:'ines_id');
select throws_ok(format($$ select public.report_chat_message(%L, 'langweilig') $$, :'hm'),
  '23514', 'report_reason_invalid', 'the reason must be one of the keys');
select throws_ok(format($$ select public.report_chat_message(%L, 'spam', %L) $$, :'hm', repeat('x', 1001)),
  '23514', 'report_note_too_long', 'the note is at most 1000 characters');

-- the report and its excerpt
select lives_ok(format($$ select public.report_chat_message(%L, 'belaestigung', 'Beleidigung') $$, :'hm'), 'Ines reports Hugo''s message');
select lives_ok(format($$ select public.report_chat_message(%L, 'unangemessen') $$, :'hgif'), 'and his GIF');
select lives_ok(format($$ select public.report_chat_message(%L, 'spam') $$, :'hbook'), 'and his book card');
select is((select count(*)::int from public.reports), 0, 'she cannot read the reports back');
reset role;
select is((select row(reported_id, conversation_id, message_id, item_kind, excerpt, post_id, comment_id)::text
             from public.reports where message_id = :'hm'),
  row(:'hugo_id'::uuid, :'grp'::uuid, :'hm'::uuid, 'message', 'Das ist unter aller Würde.', null::uuid, null::uuid)::text,
  'the report names the sender, the group, the message and its words');
select is((select excerpt from public.reports where message_id = :'hgif'), 'GIF', 'a GIF is worded „GIF“');
select is((select excerpt from public.reports where message_id = :'hbook'),
  E'Emma – Austen (quote)\n„Ein Satz“, S. 12\nWie schön.', 'a book card as the Feed words it');

-- the Orga reads the excerpt and nothing else of the group
select tests.act_as(:'olga_id');
select is((select count(*)::int from public.admin_reports() where from_message and reported_id = :'hugo_id'), 3,
  'admin_reports says which reports are about a message');
select ok(not exists (select 1 from public.admin_reports() where from_message and (from_post or from_comment)),
  'and not about a post or a comment');
select is((select array_agg(k order by k) from jsonb_object_keys(
              (public.admin_report((select r.id from public.reports r where r.message_id = :'hm')) -> 'message')) k),
  array['created_at', 'deleted', 'excerpt', 'from_buddy_read', 'hidden', 'id'],
  'the message is the excerpt, its state and whether it is a chapter comment: nothing else');
select is(public.admin_report((select r.id from public.reports r where r.message_id = :'hm')) #>> '{message,excerpt}',
  'Das ist unter aller Würde.', 'the excerpt is the words as they were');
select ok(public.admin_report((select r.id from public.reports r where r.message_id = :'hm'))::text not like '%Lesekreis%',
  'the report carries no group name');
select ok(not (public.admin_report((select r.id from public.reports r where r.message_id = :'hm')) ? 'members'),
  'no member list');
select ok(not (public.admin_report((select r.id from public.reports r where r.message_id = :'hm'))::text like '%Noch eine Zeile%'
               or public.admin_report((select r.id from public.reports r where r.message_id = :'hm'))::text like '%Von Ines%'),
  'and no other message of the group');
select is((select count(*)::int from public.messages), 0, 'the Orga reads no message through the table');
select throws_ok(format($$ select * from public.conversation_messages(%L) $$, :'grp'),
  '23514', 'message_conversation_unavailable', 'and she cannot open the group');

-- hide and unhide, logged
select throws_ok(format($$ select public.admin_hide_message(%L) $$, :'one_to_one'),
  'P0002', 'admin_message_unavailable', 'she hides a group message only, not a 1:1 one');
select throws_ok(format($$ select public.admin_hide_message(%L) $$, :'sys'),
  'P0002', 'admin_message_unavailable', 'nor a system line');
select lives_ok(format($$ select public.admin_hide_message(%L) $$, :'hm'), 'the Orga hides the message');
select lives_ok(format($$ select public.admin_hide_message(%L) $$, :'hm'), 'twice is harmless');
select is((select array_agg(action order by id) from public.admin_log_entries(200) where target_id = :'hm'),
  array['message_hidden'], 'the Protokoll has one line');
select is((select target_label || ' ' || detail::text from public.admin_log_entries(200) where target_id = :'hm'),
  'Hugo {}', 'naming the sender, not the group');

select tests.act_as(:'ines_id');
select throws_ok(format($$ select public.admin_hide_message(%L) $$, :'hm2'),
  '42501', 'admin_only', 'a member cannot hide a message');
select throws_ok(format($$ select public.report_chat_message(%L, 'spam') $$, :'hm'),
  '23514', 'report_message_unavailable', 'a hidden message is reported no more');
select is((select row(m.kind, m.body, m.hidden_at is not null)::text from public.conversation_messages(:'grp') m where m.id = :'hm'),
  row('text', '', true)::text, 'the others read a blank line with hidden_at set');
select is((select row(m.kind, m.body)::text from public.conversation_message(:'hm') m), row('text', '')::text,
  'also when the thread fetches it as a quote');
select is((select body from public.conversation_messages(:'grp') m where m.id = :'hm2'), 'Noch eine Zeile.',
  'the other messages read as they are');
select tests.act_as(:'gita_id');
select is((select body from public.conversation_messages(:'grp') m where m.id = :'hm'), '', 'every member reads the line, not the words');
select tests.act_as(:'hugo_id');
select is((select row(m.body, m.hidden_at is not null)::text from public.conversation_messages(:'grp') m where m.id = :'hm'),
  row('Das ist unter aller Würde.', true)::text, 'its author still reads hers, with hidden_at set');
select is((select body from public.conversation_message(:'hm') m), 'Das ist unter aller Würde.', 'also in the quote fetch');

select tests.act_as(:'olga_id');
select lives_ok(format($$ select public.admin_unhide_message(%L) $$, :'hm'), 'the Orga shows it again');
select lives_ok(format($$ select public.admin_unhide_message(%L) $$, :'hm'), 'twice is harmless too');
select is((select array_agg(action order by id) from public.admin_log_entries(200) where target_id = :'hm'),
  array['message_hidden', 'message_unhidden'], 'both are in the Protokoll, once each');
select tests.act_as(:'ines_id');
select is((select body from public.conversation_messages(:'grp') m where m.id = :'hm'), 'Das ist unter aller Würde.',
  'the others read it again');

-- the inbox, the push and the live event of a hide
reset role;
select tests.member('Kai') as kai_id \gset
insert into public.connections (requester_id, addressee_id, status, responded_at) values (:'gita_id', :'kai_id', 'accepted', now());
insert into public.push_subscriptions (profile_id, endpoint, p256dh, auth)
  values (:'gita_id', 'https://push.example.test/gita', repeat('B', 87), repeat('a', 22)),
         (:'ines_id', 'https://push.example.test/ines', repeat('B', 87), repeat('a', 22));
select tests.act_as(:'hugo_id');
select (public.send_message(:'grp', 'Letzte Zeile, gleich weg.', gen_random_uuid())).id as hp \gset
reset role;
select is((select count(*)::int from public.push_events where message_id = :'hp' and sent_at is null and error is null), 2,
  'the message queued a push for each of the two members with a device');
select tests.act_as(:'olga_id');
select public.admin_hide_message(:'hp');
reset role;
select is((select count(*)::int from public.push_events where message_id = :'hp' and error = 'message_hidden'), 2,
  'hidden before it was sent: both pushes are withdrawn');
select ok(not exists (select 1 from public.push_events e where e.message_id = :'hp' and public.push_delivery(e.id) is not null),
  'and the function is handed nothing to send');
select is((select count(*)::int from public.push_events where message_id = :'hm2'), 0, 'no other message is touched');

select tests.act_as(:'ines_id');
select is((select row(e ->> 'last_hidden', e ->> 'last_body', e ->> 'last_kind')::text
             from jsonb_array_elements(public.inbox() -> 'conversations') e where e ->> 'conversation_id' = :'grp'),
  row('true', '', 'text')::text, 'the others read no words as the group''s last line, and last_hidden');
select tests.act_as(:'hugo_id');
select is((select row(e ->> 'last_hidden', e ->> 'last_body')::text
             from jsonb_array_elements(public.inbox() -> 'conversations') e where e ->> 'conversation_id' = :'grp'),
  row('true', 'Letzte Zeile, gleich weg.')::text, 'its author still reads hers in the inbox');
reset role;
select is((select count(*)::int from realtime.messages
            where event = 'message.hidden' and payload ->> 'message_id' = :'hp' and (payload ->> 'hidden')::boolean
              and topic in (public.member_topic(:'gita_id'), public.member_topic(:'ines_id'), public.member_topic(:'hugo_id'))), 3,
  'the members who may read it, its author included, are told');
select ok(not exists (select 1 from realtime.messages where event = 'message.hidden' and payload::text like '%Letzte Zeile%'),
  'and the event carries no words');
-- Kai joins after the message was written (the group reads since_join): she cannot read it, so she is not told.
select tests.act_as(:'gita_id');
select public.add_group_members(:'grp', array[:'kai_id']::uuid[]);
select tests.act_as(:'olga_id');
select public.admin_unhide_message(:'hp');
reset role;
select is((select count(*)::int from realtime.messages
            where event = 'message.hidden' and payload ->> 'message_id' = :'hp'
              and topic in (public.member_topic(:'jan_id'), public.member_topic(:'kai_id'), public.member_topic(:'olga_id'))), 0,
  'nobody else: not an outsider, not a member who joined after it, not the Orga');
select is((select count(*)::int from realtime.messages
            where event = 'message.hidden' and payload ->> 'message_id' = :'hp' and not (payload ->> 'hidden')::boolean), 3,
  'showing it again tells them too');

-- 5 per 24 h, shared with the other reports
select tests.act_as(:'gita_id');
select public.report_chat_message(:'hm', 'spam');
select public.report_member(:'ines_id', 'spam');
select public.report_member(:'hugo_id', 'spam');
select public.report_chat_message(:'hm2', 'spam');
select lives_ok(format($$ select public.report_chat_message(%L, 'spam') $$, :'hgif'), 'five reports of any kind in a day');
select throws_ok(format($$ select public.report_chat_message(%L, 'spam') $$, :'hbook'),
  '23514', 'report_rate_limited', 'a sixth, a message, is refused');
select throws_ok(format($$ select public.report_member(%L, 'spam') $$, :'ines_id'),
  '23514', 'report_rate_limited', 'and so is a member report: one limit for all');

-- the excerpt outlives the group
reset role;
delete from public.conversations where id = :'grp';
select is((select row(message_id, conversation_id, excerpt, item_kind)::text from public.reports
            where reporter_id = :'ines_id' and reported_id = :'hugo_id' and excerpt = 'Das ist unter aller Würde.'),
  row(null::uuid, null::uuid, 'Das ist unter aller Würde.', 'message')::text,
  'a report of a message stays with its excerpt when the group is deleted');

-- ----------------------------------------------------- after an account goes

reset role;
delete from auth.users where id = :'ana_id';
select tests.act_as(:'olga_id');
select ok(exists (select 1 from public.admin_reports() where reporter_id is null and reported_id = :'cleo_id'),
  'a report by a member who deleted her account stays, from nobody');
select ok(not exists (select 1 from public.admin_reports() where reported_id = :'ana_id'),
  'reports about her go with her');

select * from finish();
rollback;
