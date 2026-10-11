-- Beruf, the birthday for members, and the five external links (20270308120000_profile_job_birthday_links.sql):
--   supabase test db
--
-- profiles.job (trimmed, 1–60, null), member_profile() with job and birthday ('MM-DD', never the year), the
-- normalisers per platform, set_handles() with five values, the READO links that moved out of Goodreads, who
-- reads the links, the export and the Orga's member page.

begin;
select plan(42);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('JOBL', 'job and links tests', 10);

create or replace function tests.signup(p_email text, p_name text)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          p_email, jsonb_build_object('terms_accepted', true, 'invite_code', 'JOBL', 'name', p_name),
          now(), now(), now());
  return v_id;
end;
$$;

create or replace function tests.complete(p_id uuid, p_birth date)
returns void language plpgsql as $$
begin
  update public.profiles
     set birth_date = p_birth, city = 'Kassel', lat = 51.31, lng = 9.48, genres = array['lyrik']
   where id = p_id;
  insert into public.books (profile_id, kind, position, title) values (p_id, 'top', 1, 'Emma');
  update public.profiles set completed_at = now() where id = p_id;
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

select tests.signup('jl-lena@example.com', 'Lena') as lena_id \gset
select tests.signup('jl-mia@example.com', 'Mia') as mia_id \gset
select tests.signup('jl-olga@example.com', 'Olga') as olga_id \gset
select tests.signup('jl-nina@example.com', 'Nina') as nina_id \gset
select tests.complete(:'lena_id', '1988-03-12');
select tests.complete(:'mia_id', '1991-07-30');
select tests.complete(:'olga_id', '1990-01-02');
update public.accounts set role = 'admin' where id = :'nina_id';

-- ------------------------------------------------------------------ Beruf

select tests.act_as(:'lena_id');
update public.profiles set job = '  Buchhändlerin  ' where id = auth.uid();
select is((select job from public.profiles where id = auth.uid()), 'Buchhändlerin', 'her Beruf is trimmed');
update public.profiles set job = '   ' where id = auth.uid();
select is((select job from public.profiles where id = auth.uid()), null::text, 'blank is no Beruf');
select throws_ok(format($$ update public.profiles set job = %L where id = auth.uid() $$, repeat('x', 61)),
  'job_too_long', 'at most 60 characters');
update public.profiles set job = repeat('x', 60) where id = auth.uid();
select is((select char_length(job) from public.profiles where id = auth.uid()), 60, 'exactly 60 is fine');
update public.profiles set job = 'Buchhändlerin' where id = auth.uid();
reset role;

-- ------------------------------------------------------ the birthday: day and month

select tests.act_as(:'mia_id');
select results_eq(format($$ select job, birthday from public.member_profile(%L) $$, :'lena_id'),
  $$ values ('Buchhändlerin'::text, '03-12'::text) $$,
  'a member sees her Beruf and her birthday as MM-DD');
select is((select birthday from public.member_profile(auth.uid())), '07-30', 'her own sheet has it too');
select ok(not exists (select 1 from public.member_profile(:'lena_id') m
                       where m::text like '%1988%'),
  'the year of birth is nowhere in what a member reads');
select is((select job from public.member_profile(:'olga_id')), null::text, 'no Beruf: null');
select throws_ok(format($$ select birth_date from public.profiles where id = %L $$, :'lena_id'),
  '42501', null, 'the date itself is still no member''s to read');
reset role;

-- 29 February
update public.profiles set birth_date = '1992-02-29' where id = :'olga_id';
select tests.act_as(:'mia_id');
select is((select birthday from public.member_profile(:'olga_id')), '02-29', 'born on 29 February: 02-29');
reset role;

-- ------------------------------------------------------------- the normalisers

select is(public.normalise_tiktok('  @Lena.Liest '), 'lena.liest', 'TikTok: @ and case go');
select is(public.normalise_tiktok('https://www.tiktok.com/@Lena.Liest?lang=de'), 'lena.liest',
  'TikTok: a profile link becomes the name');
select is(public.normalise_tiktok('https://vm.tiktok.com/@lena_1/video/123'), 'lena_1', 'TikTok: whatever follows is dropped');
select is(public.normalise_tiktok('a'), null::text, 'TikTok: one character is too short');
select is(public.normalise_tiktok(repeat('a', 25)), null::text, 'TikTok: 25 is too long');
select is(public.normalise_tiktok(repeat('a', 24)), repeat('a', 24), 'TikTok: 24 fits');
select is(public.normalise_tiktok('lena.'), null::text, 'TikTok: no period at the end');
select is(public.normalise_tiktok('.lena'), '.lena', 'TikTok: a period at the start is allowed');
select is(public.normalise_tiktok('lena-liest'), null::text, 'TikTok: no hyphen');

select is(public.normalise_storygraph('@Lena_Liest'), 'lena_liest', 'StoryGraph: @ and case go');
select is(public.normalise_storygraph('https://app.thestorygraph.com/profile/lena_liest?x=1'), 'lena_liest',
  'StoryGraph: a profile link becomes the name');
select is(public.normalise_storygraph('ab'), null::text, 'StoryGraph: two characters are too short');
select is(public.normalise_storygraph('lena.liest'), null::text, 'StoryGraph: no period');
select is(public.normalise_storygraph(repeat('a', 31)), null::text, 'StoryGraph: 31 is too long');

select is(public.normalise_reado('https://reado.app/de/profile/Lena_Liest'), 'Lena_Liest',
  'READO: a profile link becomes the name, case kept');
select is(public.normalise_reado('reado.app/en/profile/_readabook_._'), '_readabook_._', 'READO: _ and . are fine');
select is(public.normalise_reado('@lena liest'), null::text, 'READO: no blank');
select is(public.normalise_reado('reado.app/de'), null::text, 'READO: a link that names nobody');

-- ---------------------------------------------------------------- set_handles

select tests.act_as(:'lena_id');
select results_eq($$ select instagram, goodreads, reado, storygraph, tiktok
                       from public.set_handles('@lena.liest', 'https://www.goodreads.com/user/show/1-lena',
                                               'https://reado.app/de/profile/Lena_Liest', '@lena_liest', '@Lena.Liest') $$,
  $$ values ('lena.liest'::text, 'https://www.goodreads.com/user/show/1-lena'::text, 'Lena_Liest'::text,
             'lena_liest'::text, 'lena.liest'::text) $$,
  'five values in, five as stored out');
select throws_ok($$ select public.set_handles(null, null, 'a b') $$, 'reado_invalid', 'a READO name with a blank');
select throws_ok($$ select public.set_handles(null, null, null, 'ab') $$, 'storygraph_invalid', 'a StoryGraph name too short');
select throws_ok($$ select public.set_handles(null, null, null, null, 'lena.') $$, 'tiktok_invalid', 'a TikTok name ending with a period');
select throws_ok($$ select public.set_handles(null, 'https://reado.app/de/profile/lena') $$,
  'goodreads_link_invalid', 'a READO link is no Goodreads link');
select results_eq($$ select goodreads from public.set_handles(null, 'Lena B.') $$, $$ values ('Lena B.'::text) $$,
  'a legacy Goodreads name still goes through');
select results_eq($$ select tiktok from public.set_handles('lena_liest', null, null, null, 'lena_liest') $$,
  $$ values ('lena_liest'::text) $$, 'each platform alone is enough');
select is((select count(*)::int from public.set_handles(' ', '', ' ', '', ' ')), 1, 'all blank answers once');
select is((select count(*)::int from public.member_handles(auth.uid())), 0, 'and removes the row');
select public.set_handles('lena.liest', 'https://www.goodreads.com/lena', 'Lena_Liest', 'lena_liest', 'lena.liest');
reset role;
select throws_ok($$ insert into public.profile_handles (profile_id, tiktok) values (gen_random_uuid(), 'Lena!') $$,
  '23514', null, 'the table itself holds no other TikTok name');

-- --------------------------------------------------------- who reads the links

select tests.act_as(:'mia_id');
select is((select count(*)::int from public.member_handles(:'lena_id')), 0, 'not connected: no links');
reset role;
insert into public.connections (requester_id, addressee_id, status, responded_at)
values (:'lena_id', :'mia_id', 'accepted', now());
select tests.act_as(:'mia_id');
select results_eq(format($$ select instagram, goodreads, reado, storygraph, tiktok from public.member_handles(%L) $$, :'lena_id'),
  $$ values ('lena.liest'::text, 'https://www.goodreads.com/lena'::text, 'Lena_Liest'::text, 'lena_liest'::text, 'lena.liest'::text) $$,
  'connected: all five');
reset role;

-- ----------------------------------------------------------- Orga and export

select tests.act_as(:'nina_id');
select results_eq(format($$ select public.admin_member(%L) ->> 'job', public.admin_member(%L) ->> 'tiktok',
                                   public.admin_member(%L) ->> 'reado', public.admin_member(%L) ->> 'storygraph',
                                   public.admin_member(%L) ->> 'birth_date' $$,
                         :'lena_id', :'lena_id', :'lena_id', :'lena_id', :'lena_id'),
  $$ values ('Buchhändlerin'::text, 'lena.liest'::text, 'Lena_Liest'::text, 'lena_liest'::text, '1988-03-12'::text) $$,
  'the Orga sees the Beruf, the new links and the whole date');
reset role;

select tests.act_as(:'lena_id');
select results_eq($$ select public.export_my_data() -> 'profile' ->> 'job',
                            public.export_my_data() -> 'handles' ->> 'reado',
                            public.export_my_data() -> 'handles' ->> 'storygraph',
                            public.export_my_data() -> 'handles' ->> 'tiktok' $$,
  $$ values ('Buchhändlerin'::text, 'Lena_Liest'::text, 'lena_liest'::text, 'lena.liest'::text) $$,
  'her export has the Beruf and the new links');
reset role;

select * from finish();
rollback;
