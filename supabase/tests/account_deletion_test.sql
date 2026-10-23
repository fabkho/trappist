-- Deleting an account (#21):
--   supabase test db
--
-- As real members: delete_my_account() removes the caller entirely (auth user,
-- account, profile, books, weekend links, connections, requests, blocks both
-- ways, phone, notification settings, reports about her), while what she
-- wrote stays with the member she wrote it to, anonymised (no sender, a shared
-- number cleared) in a conversation that is read-only from then on. A
-- conversation hidden by a block, or one whose other member is already gone,
-- goes with her. A group she is in loses her membership, keeps what she wrote
-- anonymised, gets a new admin when she was its last (the longest member), and is
-- deleted when she was its last member (G2). The last admin cannot leave. Counts are of named rows only.

begin;
select plan(78);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('DELETION', 'deletion tests', 50);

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

-- Back to a server-side context without a JWT (the role guard trusts it).
create or replace function tests.as_server()
returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end;
$$;

insert into public.weekends (id, title, starts_on, ends_on, location)
  values ('de1e7e00-0000-4000-8000-000000000001', 'Abschiedswochenende', '2026-05-01', '2026-05-03', 'Eifel');

create or replace function tests.member(p_name text)
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  v_id := tests.signup(lower(p_name) || '-' || gen_random_uuid() || '@example.com',
                       jsonb_build_object('name', p_name, 'invite_code', 'DELETION'));
  update public.profiles
     set birth_date = '1985-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik']
   where id = v_id;
  insert into public.profile_weekends (profile_id, weekend_id)
    values (v_id, 'de1e7e00-0000-4000-8000-000000000001');
  insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Emma');
  update public.profiles set completed_at = now() where id = v_id;
  return v_id;
end;
$$;

create or replace function tests.connect(p_a uuid, p_b uuid)
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  insert into public.connections (requester_id, addressee_id, status, responded_at)
  values (p_a, p_b, 'accepted', now())
  returning id into v_id;
  return (select id from public.conversations where connection_id = v_id);
end;
$$;

select tests.member('Ana')   as ana_id \gset
select tests.member('Bea')   as bea_id \gset
select tests.member('Cleo')  as cleo_id \gset
select tests.member('Dora')  as dora_id \gset
select tests.member('Eva')   as eva_id \gset
select tests.member('Gaby')  as gaby_id \gset
select tests.member('Olga')  as olga_id \gset
select tests.member('Petra') as petra_id \gset
grant usage on schema tests to authenticated;

select tests.connect(:'ana_id', :'bea_id')  as ab_conv \gset
select tests.connect(:'ana_id', :'cleo_id') as ac_conv \gset
select tests.connect(:'gaby_id', :'ana_id') as ga_conv \gset

-- Ana and Bea talk; Ana shares her number; Gaby writes to Ana.
select tests.act_as(:'ana_id');
select public.set_phone('0151 23456789');
select public.set_notification_prefs(p_messages => false);
select public.save_push_subscription('https://push.example.test/ana-device-deletion', repeat('B', 87), repeat('a', 22), 'Testgerät');
select (public.send_message(:'ab_conv', 'Hallo Bea, schön dich zu sehen', gen_random_uuid())).id as ana_text \gset
select (public.share_phone(:'ab_conv', gen_random_uuid())).id as ana_phone \gset
select public.request_connection(:'dora_id') as ad_conn \gset
select public.block_member(:'cleo_id');
select public.report_member(:'bea_id', 'sonstiges', 'nur ein Test');
select tests.act_as(:'bea_id');
select (public.send_message(:'ab_conv', 'Hallo Ana!', gen_random_uuid())).id as bea_text \gset
select public.report_member(:'ana_id', 'spam');
select tests.act_as(:'eva_id');
select public.block_member(:'ana_id');
select tests.act_as(:'gaby_id');
select public.send_message(:'ga_conv', 'Ich gehe bald', gen_random_uuid());

-- ------------------------------------------------------------- privileges

select ok(not has_function_privilege('anon', 'public.delete_my_account()', 'execute'),
  'a visitor cannot delete anybody');
select ok(not has_function_privilege('authenticated', 'public.profiles_before_delete()', 'execute'),
  'the anonymising trigger is the database''s alone');

-- ------------------------------------- Gaby goes first: Ana's side of it

select lives_ok($$ select public.delete_my_account() $$, 'Gaby deletes her account');

select tests.act_as(:'ana_id');
select is(
  (select row(e ->> 'member_id', e ->> 'name', (e ->> 'departed')::boolean, (e ->> 'unread')::int)::text
     from jsonb_array_elements(public.inbox() -> 'conversations') e
    where e ->> 'conversation_id' = :'ga_conv'),
  row(null::text, null::text, true, 1)::text,
  'Ana''s conversation with Gaby stays in her inbox: departed, nobody named, the unread line still counted');
select is((select row(member_id, name)::text from public.conversation_info(:'ga_conv')),
  row(null::uuid, null::text)::text, 'the chat''s head names nobody');
select is(
  (select row(sender_id, body)::text from public.conversation_messages(:'ga_conv') where kind = 'text'),
  row(null::uuid, 'Ich gehe bald')::text, 'Gaby''s message is there, from nobody');
select throws_ok(format($$ select public.send_message(%L, 'Schade!', gen_random_uuid()) $$, :'ga_conv'),
  '23514', 'message_conversation_unavailable', 'nobody writes into it any more');
select throws_ok(format($$ select public.share_phone(%L, gen_random_uuid()) $$, :'ga_conv'),
  '23514', 'message_conversation_unavailable', 'nor shares a number into it');
select is(public.mark_read(:'ga_conv'), 1, 'she can still mark it read');
select is(public.conversation_with(:'gaby_id'), null, 'there is no conversation "with Gaby" to open from a profile');

-- ----------------------------------------------------- Ana deletes hers

select tests.act_as(:'ana_id');
select lives_ok($$ select public.delete_my_account() $$, 'Ana deletes her account');

select tests.as_server();
select is((select count(*)::int from auth.users where id = :'ana_id'), 0, 'her auth user is gone');
select is((select count(*)::int from auth.identities where user_id = :'ana_id'), 0, 'with her identities');
select is((select count(*)::int from public.accounts where id = :'ana_id'), 0, 'her account');
select is((select count(*)::int from public.profiles where id = :'ana_id'), 0, 'her profile');
select is((select count(*)::int from public.books where profile_id = :'ana_id'), 0, 'her books');
select is((select count(*)::int from public.profile_weekends where profile_id = :'ana_id'), 0, 'her weekends');
select is((select count(*)::int from public.connections where :'ana_id' in (requester_id, addressee_id)), 0,
  'her connections and requests');
select is((select count(*)::int from public.connection_request_log where requester_id = :'ana_id'), 0,
  'her request log');
select is((select count(*)::int from public.blocks where :'ana_id' in (blocker_id, blocked_id)), 0,
  'blocks, hers and against her');
select is((select count(*)::int from public.member_phones where profile_id = :'ana_id'), 0, 'her phone');
select is((select count(*)::int from public.notification_prefs where profile_id = :'ana_id'), 0,
  'her notification settings');
select is((select count(*)::int from public.push_subscriptions where profile_id = :'ana_id'), 0,
  'and the devices she got push notifications on');
select is((select count(*)::int from public.reports where reported_id = :'ana_id'), 0, 'reports about her');
select is((select reporter_id from public.reports where reported_id = :'bea_id' and note = 'nur ein Test'), null,
  'a report she made stays for the organizer, from nobody');
select is((select count(*)::int from public.messages where sender_id = :'ana_id'), 0,
  'no message names her any more');
select is((select count(*)::int from public.conversations where :'ana_id' in (member_a, member_b)), 0,
  'no conversation either');
select is((select count(*)::int from public.conversations where id = :'ga_conv'), 0,
  'the conversation with Gaby, who left before her, is gone: nobody is left to read it');
select is((select count(*)::int from public.conversations where id = :'ac_conv'), 0,
  'the one with Cleo, hidden by her block, is gone: it could never be shown again');
select is((select count(*)::int from public.conversations where id = :'ab_conv'), 1,
  'the one with Bea stays');

-- ------------------------------------------------- Bea keeps what was said

select tests.act_as(:'bea_id');
select is(
  (select row(e ->> 'member_id', e ->> 'name', e ->> 'avatar_path', (e ->> 'departed')::boolean)::text
     from jsonb_array_elements(public.inbox() -> 'conversations') e
    where e ->> 'conversation_id' = :'ab_conv'),
  row(null::text, null::text, null::text, true)::text,
  'Bea''s inbox keeps the conversation: departed, no name, no photo');
select is(
  (select row(sender_id, kind, body)::text from public.messages where id = :'ana_text'),
  row(null::uuid, 'text', 'Hallo Bea, schön dich zu sehen')::text,
  'Ana''s text stays, anonymised');
select is(
  (select row(sender_id, kind, body)::text from public.messages where id = :'ana_phone'),
  row(null::uuid, 'phone_share', '')::text,
  'her shared number is cleared');
select is((select sender_id from public.messages where id = :'bea_text'), :'bea_id'::uuid,
  'Bea''s own message is still hers');
select is((select count(*)::int from public.conversation_messages(:'ab_conv')), 4,
  'the whole conversation pages as before (connected, two texts, the cleared number)');
select throws_ok(format($$ select public.send_message(%L, 'Ana?', gen_random_uuid()) $$, :'ab_conv'),
  '23514', 'message_conversation_unavailable', 'read-only: Bea cannot write into it');
select is((select row(member_id, name)::text from public.conversation_info(:'ab_conv')),
  row(null::uuid, null::text)::text, 'the chat''s head names nobody');
select ok(not exists (select 1 from public.map_members() where id = :'ana_id'), 'Ana is off the map');
select is((select count(*)::int from public.member_profile(:'ana_id')), 0, 'and has no profile sheet');
select is(public.mark_read(:'ab_conv'), 2, 'Bea reads Ana''s last lines (the anonymised count as unread)');
select tests.as_server();
select ok(exists (select 1 from realtime.messages
                   where topic = public.member_topic(:'bea_id') and event = 'inbox.changed'
                     and payload ->> 'member_id' = :'ana_id' and payload ->> 'state' = 'none'),
  'Bea''s inbox heard the connection end, so it reloads');

select tests.act_as(:'dora_id');
select ok(not exists (select 1 from jsonb_array_elements(public.inbox() -> 'incoming') e
                       where e ->> 'member_id' = :'ana_id'), 'Ana''s request to Dora is gone');

-- -------------------------------------------- nothing readable afterwards

-- Her token outlives her for a while; it reads nothing.
select tests.act_as(:'ana_id');
select is((select count(*)::int from public.conversations where id = :'ab_conv'), 0,
  'with her old token she reads no conversation');
select is((select count(*)::int from public.messages where conversation_id = :'ab_conv'), 0, 'no message');
select is(jsonb_array_length(public.inbox() -> 'conversations'), 0, 'an empty inbox');
select throws_ok($$ select public.export_my_data() $$, '42501', 'not_signed_in', 'and no export');

-- ------------------------------------------------------------------ groups

select tests.as_server();
select tests.connect(:'dora_id', :'bea_id') \gset
select tests.connect(:'dora_id', :'cleo_id') \gset
select tests.connect(:'dora_id', :'eva_id') \gset
select tests.act_as(:'dora_id');
select public.create_group('Abschiedsrunde', array[:'bea_id', :'cleo_id', :'eva_id']::uuid[], gen_random_uuid()) as grp \gset
select tests.as_server();
-- Cleo is the longest member after Dora.
update public.chat_group_members set joined_at = now() - interval '3 days' where conversation_id = :'grp' and member_id = :'cleo_id';
select tests.act_as(:'bea_id');
select (public.send_message(:'grp', 'Ich bin bald weg', gen_random_uuid())).id as bea_gtext \gset
insert into public.message_reactions (message_id, account_id, emoji) values (:'bea_gtext', :'bea_id', '📚');
select tests.act_as(:'dora_id');
select (public.send_message(:'grp', 'Doras Wort', gen_random_uuid())).id as dora_gtext \gset
select tests.as_server();
-- A buddy read in it (G11): Dora's and Bea's comments, markers and cursors.
select tests.act_as(:'dora_id');
select public.create_buddy_read(:'grp', '{"title":"Effi Briest"}', gen_random_uuid()) as br \gset
select public.set_buddy_chapters(:'br', 'count', 2);
select (e ->> 'id') as bch1 from jsonb_array_elements(public.buddy_read(:'br') -> 'chapters') e where e ->> 'position' = '1' \gset
select (public.send_message(:'grp', 'Doras Kapitelwort', gen_random_uuid(), p_chapter => :'bch1'::uuid)).id as dora_ctext \gset
select public.set_buddy_mark(:'br', 1);
select public.mark_read(:'grp', null, :'bch1'::uuid);
select tests.act_as(:'bea_id');
select (public.send_message(:'grp', 'Beas Kapitelwort', gen_random_uuid(), p_chapter => :'bch1'::uuid)).id as bea_ctext \gset
select public.set_buddy_mark(:'br', 2);
select public.mark_read(:'grp', null, :'bch1'::uuid);
select tests.as_server();
select count(*)::int as events_before from realtime.messages where event = 'group.changed' and payload ->> 'conversation_id' = :'grp' \gset

select tests.act_as(:'dora_id');
select lives_ok($$ select public.delete_my_account() $$, 'Dora, the admin of a group, deletes her account');
select tests.as_server();
select is((select count(*)::int from public.chat_group_members where conversation_id = :'grp' and member_id = :'dora_id'), 0, 'her membership goes with her');
select is((select string_agg(p.name || '=' || m.role, ' ' order by m.role, p.name) from public.chat_group_members m
             join public.profiles p on p.id = m.member_id where m.conversation_id = :'grp'),
  'Cleo=admin Bea=member Eva=member', 'the longest member became admin: a group always has one');
select is((select string_agg(m.body || ':' || coalesce(p.name, '-'), ' ' order by m.created_at, m.id) from public.messages m
             left join public.profiles p on p.id = m.subject_id where m.conversation_id = :'grp' and m.kind = 'system' and m.body = 'group_admin'),
  'group_admin:Cleo', 'with a line that says so');
select is((select sender_id from public.messages where id = :'dora_gtext'), null::uuid, 'her words stay, with no sender („Gelöschtes Mitglied“)');
select is((select created_by from public.chat_groups where conversation_id = :'grp'), null::uuid, 'and the group has no maker any more');
select is((select count(*)::int from public.buddy_read_marks where member_id = :'dora_id')
        + (select count(*)::int from public.buddy_read_cursors where member_id = :'dora_id'), 0, 'her marker and her cursor go with her (buddy reads)');
select is((select sender_id from public.messages where id = :'dora_ctext'), null::uuid, 'her chapter comment stays, anonymised');
select is((select created_by from public.buddy_reads where id = :'br'), null::uuid, 'and the buddy read has no maker any more, and goes on');
select is((select count(*)::int from realtime.messages where event = 'group.changed' and payload ->> 'conversation_id' = :'grp') - :events_before, 3,
  'the three who are left are told, her topic is not');

select tests.act_as(:'bea_id');
select lives_ok($$ select public.delete_my_account() $$, 'Bea, a member, deletes hers');
select tests.as_server();
select is((select count(*)::int from public.message_reactions where message_id = :'bea_gtext'), 0, 'her reaction goes with her');
select is((select sender_id from public.messages where id = :'bea_gtext'), null::uuid, 'her message stays, anonymised');
select is((select sender_id from public.messages where id = :'bea_ctext'), null::uuid, 'her chapter comment too');
select is((select count(*)::int from public.buddy_read_marks where member_id = :'bea_id'), 0, 'and her marker goes');
select is((select string_agg(p.name || '=' || m.role, ' ' order by m.role, p.name) from public.chat_group_members m
             join public.profiles p on p.id = m.member_id where m.conversation_id = :'grp'), 'Cleo=admin Eva=member', 'the admin is the same');
select tests.act_as(:'eva_id');
select is((select count(*)::int from public.conversation_messages(:'grp', null, 50) where body = 'Ich bin bald weg' and sender_id is null), 1,
  'and Eva reads it');
select tests.act_as(:'cleo_id');
select lives_ok($$ select public.delete_my_account() $$, 'Cleo, the admin, deletes hers');
select tests.as_server();
select is((select string_agg(p.name || '=' || m.role, ' ' order by m.role, p.name) from public.chat_group_members m
             join public.profiles p on p.id = m.member_id where m.conversation_id = :'grp'), 'Eva=admin', 'Eva is admin now');
select tests.act_as(:'eva_id');
select lives_ok($$ select public.delete_my_account() $$, 'Eva, the last member, deletes hers');
select tests.as_server();
select is((select count(*)::int from public.conversations where id = :'grp'), 0, 'a group left with nobody is deleted');
select is((select count(*)::int from public.messages where conversation_id = :'grp'), 0, 'with its messages');
select is((select count(*)::int from public.chat_groups where conversation_id = :'grp'), 0, 'and its group row');
select is((select count(*)::int from public.buddy_reads where id = :'br')
        + (select count(*)::int from public.buddy_read_chapters where buddy_read_id = :'br')
        + (select count(*)::int from public.messages where id in (:'dora_ctext', :'bea_ctext')), 0,
  'and its buddy reads, their chapters and the comments');

-- The others are banned or have not finished: the longest member gets the role anyway, and it waits for her.
select tests.member('Fia') as fia_id \gset
select tests.member('Gus') as gus_id \gset
select tests.member('Hal') as hal_id \gset
select tests.connect(:'fia_id', :'gus_id') \gset
select tests.connect(:'fia_id', :'hal_id') \gset
select tests.act_as(:'fia_id');
select public.create_group('Wartende', array[:'gus_id', :'hal_id']::uuid[], gen_random_uuid()) as grp2 \gset
select tests.as_server();
update public.chat_group_members set joined_at = now() - interval '2 days' where conversation_id = :'grp2' and member_id = :'hal_id';
update public.accounts set banned_at = now() where id in (:'gus_id', :'hal_id');
select tests.act_as(:'fia_id');
select lives_ok($$ select public.delete_my_account() $$, 'Fia, the admin, deletes hers while the two others are banned');
select tests.as_server();
select is((select string_agg(p.name || '=' || m.role, ' ' order by m.role, p.name) from public.chat_group_members m
             join public.profiles p on p.id = m.member_id where m.conversation_id = :'grp2'), 'Hal=admin Gus=member',
  'the group stays, the longest member holds the role (dormant until her unban)');
update public.accounts set banned_at = null where id = :'hal_id';
select tests.act_as(:'hal_id');
select is(public.rename_group(:'grp2', 'Wieder da'), 'Wieder da', 'unbanned, she acts as its admin');
select tests.as_server();

-- A group that has no admin (made so by hand) is healed by the deletion of any member, an admin or not.
select tests.member('Ivo') as ivo_id \gset
select tests.member('Jan') as jan_id \gset
select tests.member('Kai') as kai_id \gset
select tests.connect(:'ivo_id', :'jan_id') \gset
select tests.connect(:'ivo_id', :'kai_id') \gset
select tests.act_as(:'ivo_id');
select public.create_group('Ohne Admin', array[:'jan_id', :'kai_id']::uuid[], gen_random_uuid()) as grp3 \gset
select tests.as_server();
update public.chat_group_members set role = 'member' where conversation_id = :'grp3';
select tests.act_as(:'kai_id');
select lives_ok($$ select public.delete_my_account() $$, 'a member who is no admin deletes her account from a group without one');
select tests.as_server();
select is((select count(*)::int from public.chat_group_members where conversation_id = :'grp3' and role = 'admin'), 1, 'it has an admin again');

-- -------------------------------------------------------- the last admin

select tests.as_server();
update public.accounts set is_host = false, role = 'member' where role = 'admin';
update public.accounts set role = 'admin' where id = :'olga_id';
select tests.act_as(:'olga_id');
select throws_ok($$ select public.delete_my_account() $$, '23514', 'account_last_admin',
  'the only admin cannot delete her account');
select tests.as_server();
update public.accounts set role = 'admin' where id = :'petra_id';
select tests.act_as(:'olga_id');
select lives_ok($$ select public.delete_my_account() $$, 'with a second admin, she can');
select tests.as_server();
select is((select count(*)::int from auth.users where id = :'olga_id'), 0, 'and is gone');

select * from finish();
rollback;
