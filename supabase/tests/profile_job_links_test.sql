-- Beruf, the birthday for members, and the external links (20270308120000_profile_job_birthday_links.sql):
--   supabase test db
--
-- profiles.job (trimmed, 1–60, null), member_profile() with job and birthday ('MM-DD', never the year), the
-- normalisers per platform, set_handles() with six values, the READO links that moved out of Goodreads, who
-- reads the links, the export and the Orga's member page.

begin;
select plan(57);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('JOBL', 'job and links tests', 10);

create or replace function tests.signup(p_email text, p_name text, p_id uuid default gen_random_uuid())
returns uuid language plpgsql as $$
declare v_id uuid := p_id;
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

-- Lena bekommt eine feste Kennung, die „1988" enthält: die Prüfung unten, dass das Geburtsjahr
-- nirgends steht, darf sich nicht an ihrer uuid stoßen (deren Hex-Text zufällig ein Jahr enthalten
-- kann — das war der Wackler).
select tests.signup('jl-lena@example.com', 'Lena', '1988a1b2-0000-4000-8000-000000000001') as lena_id \gset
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
-- Jeder Wert, den das Blatt trägt, wird geprüft — außer ihrer Kennung: eine uuid ist Hex, und vier
-- davon können zufällig „1988" ergeben. Das war der Wackler dieses Tests (etwa jeder zweitausendste
-- Lauf); mit Lenas fester Kennung oben ist der Fall jetzt immer da.
select ok(not exists (select 1 from public.member_profile(:'lena_id') m,
                            jsonb_each_text(to_jsonb(m) - 'id') f
                       where f.value like '%1988%'),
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

select is(public.normalise_fable('https://fable.co/fabler/Nela-138806641854?referralID=XCAdmY4Pth'), 'nela-138806641854',
  'Fable: a profile link becomes the slug, the query goes');
select is(public.normalise_fable('fable.co/fabler/sissi-and-the-books-336607721667'), 'sissi-and-the-books-336607721667',
  'Fable: the scheme may be left out');
select is(public.normalise_fable('nela-138806641854'), 'nela-138806641854', 'Fable: the bare slug is fine');
select is(public.normalise_fable('lena_liest'), null::text, 'Fable: a name without the number leads nowhere');
select is(public.normalise_fable('https://fable.co/'), null::text, 'Fable: the home page names nobody');

select is(public.normalise_bookie('www.bookie.de/profil/lena'), 'https://www.bookie.de/profil/lena', 'Bookie: https:// is added');
select is(public.normalise_bookie('http://bookie.de/u/lena?x=1#top'), 'https://bookie.de/u/lena?x=1', 'Bookie: http becomes https, the fragment goes');
select is(public.normalise_bookie('https://bookie.de/'), null::text, 'Bookie: the home page names nobody');
select is(public.normalise_bookie('https://bookie.de.evil.example/x'), null::text, 'Bookie: another host is refused');
select is(public.normalise_bookie('https://example.com/bookie.de/x'), null::text, 'Bookie: bookie.de in the path is refused');
select is(public.normalise_bookie('https://links.bookietheapp.de/profile/anna96'), 'anna96', 'Bookie: the profile link becomes the name');
select is(public.normalise_bookie('www.links.bookietheapp.de/profile/Anna96/?x=1#top'), 'Anna96', 'Bookie: no scheme, www, slash, query, fragment; case kept');
select is(public.normalise_bookie('anna96'), 'anna96', 'Bookie: a bare name');
select is(public.normalise_bookie('@anna96'), 'anna96', 'Bookie: a name with @');
select is(public.normalise_bookie('https://links.bookietheapp.de/'), null::text, 'Bookie: the link without a name');
select is(public.normalise_bookie('https://example.com/profile/anna96'), null::text, 'Bookie: a foreign domain');
select is(public.normalise_bookie('anna 96!'), null::text, 'Bookie: garbage');
select is(public.normalise_bookie('bookie.de'), null::text, 'Bookie: a bare host names nobody');

select is(public.normalise_reado('https://reado.app/de/profile/Lena_Liest'), 'Lena_Liest',
  'READO: a profile link becomes the name, case kept');
select is(public.normalise_reado('reado.app/en/profile/_readabook_._'), '_readabook_._', 'READO: _ and . are fine');
select is(public.normalise_reado('@lena liest'), null::text, 'READO: no blank');
select is(public.normalise_reado('reado.app/de'), null::text, 'READO: a link that names nobody');

-- ---------------------------------------------------------------- set_handles

select tests.act_as(:'lena_id');
select results_eq($$ select instagram, goodreads, reado, tiktok, fable, bookie
                       from public.set_handles('@lena.liest', 'https://www.goodreads.com/user/show/1-lena',
                                               'https://reado.app/de/profile/Lena_Liest', '@Lena.Liest',
                                               'https://fable.co/fabler/lena-123456789', 'bookie.de/profil/lena') $$,
  $$ values ('lena.liest'::text, 'https://www.goodreads.com/user/show/1-lena'::text, 'Lena_Liest'::text,
             'lena.liest'::text, 'lena-123456789'::text, 'https://bookie.de/profil/lena'::text) $$,
  'six values in, six as stored out');
select is((select bookie from public.set_handles(null, null, null, null, null, 'https://links.bookietheapp.de/profile/anna96')), 'anna96',
  'set_handles keeps the bare Bookie name');
select throws_ok($$ select public.set_handles(null, null, 'a b') $$, 'reado_invalid', 'a READO name with a blank');
select throws_ok($$ select public.set_handles(null, null, null, null, 'lena') $$, 'fable_invalid', 'a Fable name without a profile number');
select throws_ok($$ select public.set_handles(null, null, null, null, null, 'https://example.com/lena') $$, 'bookie_invalid', 'a Bookie link to another site');
select throws_ok($$ select public.set_handles(null, null, null, 'lena.') $$, 'tiktok_invalid', 'a TikTok name ending with a period');
select throws_ok($$ select public.set_handles(null, 'https://reado.app/de/profile/lena') $$,
  'goodreads_link_invalid', 'a READO link is no Goodreads link');
select results_eq($$ select goodreads from public.set_handles(null, 'Lena B.') $$, $$ values ('Lena B.'::text) $$,
  'a legacy Goodreads name still goes through');
select results_eq($$ select tiktok from public.set_handles('lena_liest', null, null, 'lena_liest') $$,
  $$ values ('lena_liest'::text) $$, 'each platform alone is enough');
select is((select count(*)::int from public.set_handles(' ', '', ' ', '', ' ', ' ')), 1, 'all blank answers once');
select is((select count(*)::int from public.member_handles(auth.uid())), 0, 'and removes the row');
select public.set_handles('lena.liest', 'https://www.goodreads.com/lena', 'Lena_Liest', 'lena.liest', 'lena-123456789', 'https://bookie.de/profil/lena');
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
select results_eq(format($$ select instagram, goodreads, reado, tiktok, fable, bookie from public.member_handles(%L) $$, :'lena_id'),
  $$ values ('lena.liest'::text, 'https://www.goodreads.com/lena'::text, 'Lena_Liest'::text, 'lena.liest'::text,
             'lena-123456789'::text, 'https://bookie.de/profil/lena'::text) $$,
  'connected: all six');
reset role;

-- ----------------------------------------------------------- Orga and export

select tests.act_as(:'nina_id');
select results_eq(format($$ select public.admin_member(%L) ->> 'job', public.admin_member(%L) ->> 'tiktok',
                                   public.admin_member(%L) ->> 'reado', public.admin_member(%L) ->> 'fable',
                                   public.admin_member(%L) ->> 'bookie', public.admin_member(%L) ->> 'birth_date' $$,
                         :'lena_id', :'lena_id', :'lena_id', :'lena_id', :'lena_id', :'lena_id'),
  $$ values ('Buchhändlerin'::text, 'lena.liest'::text, 'Lena_Liest'::text, 'lena-123456789'::text,
             'https://bookie.de/profil/lena'::text, '1988-03-12'::text) $$,
  'the Orga sees the Beruf, the new links and the whole date');
reset role;

select tests.act_as(:'lena_id');
select results_eq($$ select public.export_my_data() -> 'profile' ->> 'job',
                            public.export_my_data() -> 'handles' ->> 'reado',
                            public.export_my_data() -> 'handles' ->> 'fable',
                            public.export_my_data() -> 'handles' ->> 'bookie',
                            public.export_my_data() -> 'handles' ->> 'tiktok' $$,
  $$ values ('Buchhändlerin'::text, 'Lena_Liest'::text, 'lena-123456789'::text, 'https://bookie.de/profil/lena'::text,
             'lena.liest'::text) $$,
  'her export has the Beruf and the new links');
reset role;

select * from finish();
rollback;
