-- The Orga's numbers about groups (admin_group_stats, owner decision 2026-10-23: numbers only, no names):
--   supabase test db
--
-- Admin only; the counts move by exactly what was made (the seed's groups are there too, so every check is a difference);
-- the answer holds seven counts and nothing else (no name, no id, no row per group); communities sit beside the four old counts, never folded into groups; the report of a group message carries no group name.

begin;
select plan(18);

create schema if not exists tests;

insert into public.invite_codes (code, label, max_uses) values ('GROUPSTATS', 'group stats tests', 10);

create or replace function tests.signup(p_email text)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          p_email, '{"terms_accepted":true,"invite_code":"GROUPSTATS"}'::jsonb, now(), now(), now());
  return v_id;
end;
$$;

create or replace function tests.act_as(p_id uuid)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
  set local role authenticated;
end;
$$;

select tests.signup('stats-admin@example.com') as admin_id \gset
select tests.signup('stats-member@example.com') as member_id \gset
select tests.signup('stats-member2@example.com') as member2_id \gset
update public.accounts set role = 'admin' where id = :'admin_id';

-- the numbers before
select tests.act_as(:'admin_id');
select public.admin_group_stats() as before \gset
reset role;

-- three groups (one made 40 days ago), two buddy reads (one finished, one running)
create or replace function tests.group(p_title text, p_age interval)
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  insert into public.conversations (kind) values ('group') returning id into v_id;
  insert into public.chat_groups (conversation_id, title, history, created_at)
  values (v_id, p_title, 'since_join', now() - p_age);
  return v_id;
end;
$$;

create or replace function tests.community(p_title text, p_age interval)
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  insert into public.conversations (kind) values ('group') returning id into v_id;
  insert into public.chat_groups (conversation_id, title, history, visibility, description, created_at)
  values (v_id, p_title, 'all', 'public', 'Text', now() - p_age);
  return v_id;
end;
$$;

select tests.group('Geheimer Lesekreis A', interval '1 day') as g1 \gset
select tests.group('Geheimer Lesekreis B', interval '40 days') as g2 \gset
select tests.group('Geheimer Lesekreis C', interval '0') as g3 \gset
insert into public.buddy_reads (conversation_id, book_title, status, finished_at)
values (:'g1', 'Geheimes Buch', 'finished', now()), (:'g2', 'Anderes Buch', 'active', null);

-- two communities: one recent, one 40 days old; three active memberships and one who left
select tests.community('Offene Runde A', interval '1 day') as c1 \gset
select tests.community('Offene Runde B', interval '40 days') as c2 \gset
insert into public.chat_group_members (conversation_id, member_id, role, added_by)
values (:'c1', :'admin_id', 'admin', null), (:'c1', :'member_id', 'member', :'admin_id'),
       (:'c1', :'member2_id', 'member', :'admin_id'), (:'c2', :'admin_id', 'admin', null);
update public.chat_group_members set left_at = now(), left_reason = 'left'
 where conversation_id = :'c1' and member_id = :'member2_id';

-- a member cannot read them, nobody signed in neither
select tests.act_as(:'member_id');
select throws_ok($$ select public.admin_group_stats() $$, '42501', 'admin_only', 'a member is refused');
reset role;
select tests.act_as(:'admin_id');
select set_config('tests.after', public.admin_group_stats()::text, true);

select is((current_setting('tests.after')::jsonb ->> 'groups')::int - (:'before'::jsonb ->> 'groups')::int, 3,
  'three groups more');
select is((current_setting('tests.after')::jsonb ->> 'groups_last_30_days')::int - (:'before'::jsonb ->> 'groups_last_30_days')::int, 2,
  'two of them of the last 30 days');
select is((current_setting('tests.after')::jsonb ->> 'buddy_reads_started')::int - (:'before'::jsonb ->> 'buddy_reads_started')::int, 2,
  'two buddy reads started');
select is((current_setting('tests.after')::jsonb ->> 'buddy_reads_finished')::int - (:'before'::jsonb ->> 'buddy_reads_finished')::int, 1,
  'one finished');
select is((current_setting('tests.after')::jsonb ->> 'communities')::int - (:'before'::jsonb ->> 'communities')::int, 2,
  'two communities more');
select is((current_setting('tests.after')::jsonb ->> 'communities_last_30_days')::int - (:'before'::jsonb ->> 'communities_last_30_days')::int, 1,
  'one of them of the last 30 days');
select is((current_setting('tests.after')::jsonb ->> 'community_members')::int - (:'before'::jsonb ->> 'community_members')::int, 3,
  'three active members in communities (the left one not counted)');
select is((select array_agg(k order by k) from jsonb_object_keys(current_setting('tests.after')::jsonb) k),
  array['buddy_reads_finished', 'buddy_reads_started', 'communities', 'communities_last_30_days', 'community_members', 'groups', 'groups_last_30_days'], 'seven counts and nothing else');
select ok(not (select bool_or(jsonb_typeof(v) <> 'number') from jsonb_each(current_setting('tests.after')::jsonb) e(k, v)),
  'every one is a number');
select ok(current_setting('tests.after') not like '%Lesekreis%' and current_setting('tests.after') not like '%Buch%',
  'no name in the answer');
select is(jsonb_typeof(public.admin_group_stats()), 'object', 'one object, no row per group');

-- a deleted group goes out of the count with its reads
reset role;
delete from public.conversations where id = :'g1';
select tests.act_as(:'admin_id');
select is((public.admin_group_stats() ->> 'groups')::int - (:'before'::jsonb ->> 'groups')::int, 2, 'a deleted group is not counted');
select is((public.admin_group_stats() ->> 'buddy_reads_finished')::int - (:'before'::jsonb ->> 'buddy_reads_finished')::int, 0,
  'nor its read');

-- a deleted community goes out with its members
reset role;
delete from public.conversations where id = :'c1';
select tests.act_as(:'admin_id');
select is((public.admin_group_stats() ->> 'communities')::int - (:'before'::jsonb ->> 'communities')::int, 1,
  'a deleted community is not counted');
select is((public.admin_group_stats() ->> 'community_members')::int - (:'before'::jsonb ->> 'community_members')::int, 1,
  'nor its members');

-- not for anon
reset role;
set local role anon;
select throws_ok($$ select public.admin_group_stats() $$, '42501', null, 'anon cannot call it');
reset role;
select has_function('public', 'admin_group_stats', array[]::text[], 'the function exists');

select * from finish();
rollback;
