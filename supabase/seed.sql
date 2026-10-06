-- Local development seed. Never runs against a hosted project.

-- Codes without a weekend: whoever signs up with one has no weekend until a
-- weekend's code or the Orga gives her one (weekend-bound codes further down).
insert into public.invite_codes (code, label, max_uses, expires_at) values
  ('RETREAT26', 'Local dev — reusable',        100, null),
  ('MAI2026',   'Mai-Wochenende 2026',          10, now() + interval '90 days'),
  ('ONCE',      'Single use, for testing',        1, null),
  ('ABGELAUFEN','Expired, for testing',          10, now() - interval '1 day');

-- The real retreats, taken from the bookretreats.de catalogue (spec 10). Past
-- weekends stay active: members pick the ones they attended, not the ones still
-- to come.
insert into public.weekends (title, starts_on, ends_on, location, is_active) values
  ('Stille Wasser am Bodensee',            '2025-05-11', '2025-05-18', 'Bodensee, Baden-Württemberg',    true),
  ('Meeresrauschen und Marguerite Duras',  '2025-08-03', '2025-08-10', 'Ostsee, Mecklenburg-Vorpommern', true),
  ('Ein Austen-Herbst im Schwarzwald',     '2025-11-12', '2025-11-18', 'Schwarzwald, Baden-Württemberg', true),
  ('Wintermärchen im Allgäu',              '2025-12-14', '2025-12-21', 'Allgäu, Bayern',                 true),
  ('Volumne 16',                           '2026-03-27', '2026-03-30', 'Landal de Waufsberg',            true),
  ('Die Stille des Waldes',                '2026-06-14', '2026-06-16', 'Schwarzwald, Baden-Württemberg', true),
  ('Atem der Küste',                       '2026-09-04', '2026-09-11', 'Ostsee, Schleswig-Holstein',     true),
  ('Grünes Herz der Alpen',                '2026-10-20', '2026-10-28', 'Bayerische Alpen, Bayern',       true),
  ('Abgesagt — Nordsee 2026',              '2026-04-10', '2026-04-12', 'Sylt, Schleswig-Holstein',       false);

-- ------------------------------------------------------------------ members
--
-- A ready-made member for clicking through the app locally, dev@trappist.local,
-- and fourteen demo members spread across Germany so the map is not empty. Sign
-- in with any of their addresses; the six-digit code lands in Mailpit
-- (http://127.0.0.1:54324). Inserted already confirmed, so the signup trigger
-- admits each straight away (account + profile, one RETREAT26 use). Not on
-- trappist.test, which the Vitest suite sweeps.
--
-- All of them are complete, the dev account included: she is on the map and
-- the map is open to her. To see the wizard, sign up a new member instead.
--
-- Birthdays are spread around the day the seed runs (`birthday_in_days`: 0 is
-- today, 1 tomorrow, negative ones are past), so the Orga's birthday views are
-- never empty locally; the year is the one below. Dev's is in three days.
--
-- Two more for the Orga (M5): Nina Sommer (nina@trappist.local), admin and the
-- host (Gastgeberin), and Sandra Klein, banned by Nina (see the Orga section).
--
-- Their pins go through the same jitter as everybody's: the city centres below
-- are written like the wizard writes them and the profiles_prepare trigger
-- moves each ~2 km, afresh on every reset. No photos: initials avatars.
--
-- `on conflict do nothing` keeps this section safe to run again on its own
-- against a stack that already has the dev account.

create temporary table seed_members (
  n           integer primary key,
  email       text not null,
  name        text not null,
  birth_year  integer not null,
  birthday_in_days integer not null,
  city        text not null,
  lat         double precision not null,
  lng         double precision not null,
  genres      text[] not null,
  genre_other text,
  bio         text,
  weekends    text[] not null,
  top_books   jsonb not null,
  hate_books  jsonb not null default '[]'
);

insert into seed_members
  (n, email, name, birth_year, birthday_in_days, city, lat, lng, genres, genre_other, bio, weekends, top_books, hate_books)
values
  (1, 'dev@trappist.local', 'Dev Testerin', 1990, 3, 'Leipzig', 51.3397, 12.3731,
   array['klassiker'], null, 'Das Konto zum Ausprobieren. Liest alles, was die Tests hergeben.',
   array['Volumne 16', 'Die Stille des Waldes'],
   '[{"title":"Emma","author":"Jane Austen"},{"title":"Der Zauberberg","author":"Thomas Mann"}]', '[]'),
  (2, 'clara@trappist.local', 'Clara Weber', 1987, 0, 'Hamburg', 53.5511, 9.9937,
   array['literarische-fiktion', 'klassiker'], null, 'Lese am liebsten an der Elbe, mit Tee und ohne Handy.',
   array['Meeresrauschen und Marguerite Duras', 'Atem der Küste'],
   '[{"title":"Middlemarch","author":"George Eliot"},{"title":"Die Wand","author":"Marlen Haushofer"}]',
   '[{"title":"Ulysses","author":"James Joyce"}]'),
  (3, 'johanna@trappist.local', 'Johanna Krüger', 1992, 5, 'Berlin', 52.5200, 13.4050,
   array['romance', 'young-adult'], null, 'Buchhändlerin in Kreuzberg. Ich empfehle zu viel und bereue nichts.',
   array['Volumne 16', 'Die Stille des Waldes'],
   '[{"title":"Stolz und Vorurteil","author":"Jane Austen"},{"title":"Normale Menschen","author":"Sally Rooney"}]',
   '[{"title":"Der Alchimist","author":"Paulo Coelho"}]'),
  (4, 'mira@trappist.local', 'Mira Hoffmann', 1985, 12, 'Berlin', 52.5200, 13.4050,
   array['krimi-thriller'], null, null,
   array['Volumne 16'],
   '[{"title":"Der Schatten des Windes","author":"Carlos Ruiz Zafón"}]', '[]'),
  (5, 'lena@trappist.local', 'Lena Schmidt', 1979, 25, 'München', 48.1374, 11.5755,
   array['historischer-roman', 'biografie-memoir'], null, 'Bergwandern, Hörbücher und abends ein dickes Buch.',
   array['Wintermärchen im Allgäu', 'Grünes Herz der Alpen'],
   '[{"title":"Die Säulen der Erde","author":"Ken Follett"},{"title":"Becoming","author":"Michelle Obama"}]',
   '[{"title":"Shades of Grey","author":"E. L. James"}]'),
  (6, 'sophie@trappist.local', 'Sophie Wagner', 1995, -20, 'Köln', 50.9375, 6.9603,
   array['fantasy-sf', 'andere'], 'Graphic Novels', 'Ich zeichne, was ich lese.',
   array['Ein Austen-Herbst im Schwarzwald'],
   '[{"title":"Der Herr der Ringe","author":"J. R. R. Tolkien"},{"title":"Die unendliche Geschichte","author":"Michael Ende"}]',
   '[]'),
  (7, 'anna@trappist.local', 'Anna Becker', 1983, 1, 'Freiburg im Breisgau', 47.9990, 7.8421,
   array['lyrik', 'klassiker'], null, 'Lyrik zum Frühstück, Romane zum Abendessen.',
   array['Ein Austen-Herbst im Schwarzwald', 'Die Stille des Waldes'],
   '[{"title":"Effi Briest","author":"Theodor Fontane"}]',
   '[{"title":"Moby Dick","author":"Herman Melville"}]'),
  (8, 'katharina@trappist.local', 'Katharina Fischer', 1990, 45, 'Dresden', 51.0504, 13.7373,
   array['sachbuch', 'literarische-fiktion'], null, 'Ärztin, Leserin, Gärtnerin. Meistens in dieser Reihenfolge.',
   array['Volumne 16'],
   '[{"title":"Unterleuten","author":"Juli Zeh"},{"title":"Eine kurze Geschichte der Menschheit","author":"Yuval Noah Harari"}]',
   '[]'),
  (9, 'marie@trappist.local', 'Marie Schulz', 1988, 90, 'Münster', 51.9607, 7.6261,
   array['krimi-thriller', 'romance'], null, 'Fahrrad, Krimi, Kaffee.',
   array['Meeresrauschen und Marguerite Duras'],
   '[{"title":"Gone Girl","author":"Gillian Flynn"}]',
   '[{"title":"Faust","author":"Johann Wolfgang von Goethe"}]'),
  (10, 'paula@trappist.local', 'Paula Neumann', 1998, 140, 'Bremen', 53.0793, 8.8017,
   array['young-adult', 'fantasy-sf'], null, 'Ich studiere Germanistik und lese trotzdem gern.',
   array['Atem der Küste'],
   '[{"title":"Das Lied der Krähen","author":"Leigh Bardugo"},{"title":"Momo","author":"Michael Ende"}]', '[]'),
  (11, 'helena@trappist.local', 'Helena Richter', 1962, 200, 'Heidelberg', 49.3988, 8.6724,
   array['klassiker', 'biografie-memoir'], null, 'Lehrerin im Ruhestand. Endlich Zeit für die langen Bücher.',
   array['Stille Wasser am Bodensee', 'Ein Austen-Herbst im Schwarzwald'],
   '[{"title":"Anna Karenina","author":"Leo Tolstoi"},{"title":"Meine geniale Freundin","author":"Elena Ferrante"}]',
   '[{"title":"Der Fänger im Roggen","author":"J. D. Salinger"}]'),
  (12, 'greta@trappist.local', 'Greta Hansen', 1993, 260, 'Kiel', 54.3233, 10.1228,
   array['literarische-fiktion'], null, 'Segeln im Sommer, lesen im Winter.',
   array['Meeresrauschen und Marguerite Duras', 'Atem der Küste'],
   '[{"title":"Mittagsstunde","author":"Dörte Hansen"}]', '[]'),
  (13, 'ida@trappist.local', 'Ida Lehmann', 1981, 320, 'Nürnberg', 49.4521, 11.0767,
   array['historischer-roman', 'lyrik'], null, null,
   array['Grünes Herz der Alpen'],
   '[{"title":"Der Name der Rose","author":"Umberto Eco"}]',
   '[{"title":"Der Process","author":"Franz Kafka"}]'),
  (14, 'nina@trappist.local', 'Nina Sommer', 1984, 60, 'Kassel', 51.3127, 9.4797,
   array['literarische-fiktion', 'klassiker'], null, 'Ich organisiere die Wochenenden und freue mich auf jede von euch.',
   array['Stille Wasser am Bodensee', 'Volumne 16', 'Die Stille des Waldes', 'Atem der Küste'],
   '[{"title":"Middlemarch","author":"George Eliot"},{"title":"Die Wellen","author":"Virginia Woolf"}]', '[]'),
  (15, 'sandra@trappist.local', 'Sandra Klein', 1976, 30, 'Wiesbaden', 50.0782, 8.2398,
   array['sachbuch'], null, 'Netzwerkerin.',
   array['Wintermärchen im Allgäu'],
   '[{"title":"Die Kunst des klaren Denkens","author":"Rolf Dobelli"}]', '[]');

-- Her birthday `days` from today, in `year`; a 29 February that lands in a
-- common year becomes the 28th.
create or replace function pg_temp.seed_birth_date(year integer, days integer) returns date language sql as $$
  select make_date(year, extract(month from d)::int,
                   least(extract(day from d)::int,
                         extract(day from (make_date(year, extract(month from d)::int, 1)
                                           + interval '1 month' - interval '1 day'))::int))
    from (select (now() at time zone 'Europe/Berlin')::date + days as d) t;
$$;

-- de000000-0000-4000-8000-0000000000NN, the dev account being 01.
create or replace function pg_temp.seed_id(n integer) returns uuid language sql immutable as $$
  select ('de000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$;

-- GoTrue scans the token columns into Go strings, so they must be '' rather
-- than NULL, and the email identity row has to exist for code sign-in.
insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
select pg_temp.seed_id(n), '00000000-0000-0000-0000-000000000000',
       'authenticated', 'authenticated', email, '', now(),
       '{"provider":"email","providers":["email"]}',
       jsonb_build_object('invite_code', 'RETREAT26', 'terms_accepted', true),
       now(), now(), '', '', '', ''
  from seed_members
 order by n
on conflict (id) do nothing;

insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at)
select gen_random_uuid(), pg_temp.seed_id(n), pg_temp.seed_id(n)::text, 'email',
       jsonb_build_object('sub', pg_temp.seed_id(n), 'email', email, 'email_verified', true),
       now(), now()
  from seed_members
on conflict do nothing;

-- The wizard's answers, written as the wizard writes them: the city centre goes
-- in, the trigger stores a jittered pin.
update public.profiles p
   set name = d.name, birth_date = pg_temp.seed_birth_date(d.birth_year, d.birthday_in_days),
       city = d.city, lat = d.lat, lng = d.lng,
       genres = d.genres, genre_other = d.genre_other, bio = d.bio, wizard_step = 'bio'
  from seed_members d
 where p.id = pg_temp.seed_id(d.n);

insert into public.profile_weekends (profile_id, weekend_id)
select pg_temp.seed_id(d.n), w.id
  from seed_members d
  cross join unnest(d.weekends) as t(title)
  join public.weekends w on w.title = t.title
on conflict do nothing;

insert into public.books (profile_id, kind, position, title, author)
select pg_temp.seed_id(d.n), l.kind, b.ord, b.item ->> 'title', b.item ->> 'author'
  from seed_members d
  cross join lateral (values ('top', d.top_books), ('hate', d.hate_books)) as l(kind, items)
  cross join lateral jsonb_array_elements(l.items) with ordinality as b(item, ord)
on conflict (profile_id, kind, position) do nothing;

-- "Mehr über dich" (all optional), for a few of them, so the sheets look lived in.
-- Anna and Clara also have the two handles; the dev account is connected to
-- Anna, so her sheet shows them there, and nobody else's does.
update public.profiles p
   set top_screens = m.screens, reading_language = m.lang, drinks = m.drinks, drink_other = m.drink_other,
       emojis = m.emojis, hobbies = m.hobbies, hobby_other = m.hobby_other
  from (values
    (1, array['Gilmore Girls', 'Stolz und Vorurteil (2005)'], 'mixed', array['kaffee', 'tee'], null,
        array['📚', '☕', '🌿'], array['wandern', 'kochen'], null),
    (2, array['Normal People'], 'en', array['tee'], null,
        array['🌊', '📖'], array['schwimmen', 'reisen', 'fotografie'], null),
    (3, array['Bridgerton', 'Little Women', 'Fleabag'], 'mixed', array['matcha', 'andere'], 'Chai Latte',
        array['💜', '✨', '📚'], array['yoga', 'tanzen', 'andere'], 'Podcasts'),
    (5, array['Der Bergdoktor'], 'de', array['kaffee'], null,
        array['⛰️'], array['wandern', 'radfahren'], null),
    (6, array['Arcane', 'Studio Ghibli'], 'en', array['red-bull'], null,
        array['🎨', '🐉'], array['malen'], null),
    (7, array['Babylon Berlin', 'Call the Midwife'], 'de', array['tee', 'kaffee'], null,
        array['🌸', '☕', '📜'], array['garten', 'backen', 'musik'], null),
    (14, array['Downton Abbey'], 'mixed', array['kaffee'], null,
        array['📚', '🍷'], array['reisen', 'kochen'], null)
  ) as m(n, screens, lang, drinks, drink_other, emojis, hobbies, hobby_other)
 where p.id = pg_temp.seed_id(m.n);

insert into public.books (profile_id, kind, position, title, author)
select pg_temp.seed_id(s.n), 'sub', s.pos, s.title, s.author
  from (values
    (1, 1, 'Krieg und Frieden', 'Leo Tolstoi'),
    (1, 2, 'Der Mann ohne Eigenschaften', 'Robert Musil'),
    (3, 1, 'Unendlicher Spaß', 'David Foster Wallace'),
    (7, 1, 'Die Buddenbrooks', 'Thomas Mann'),
    (7, 2, 'Infinite Jest', null),
    (14, 1, 'Ulysses', 'James Joyce')
  ) as s(n, pos, title, author)
on conflict (profile_id, kind, position) do nothing;

insert into public.profile_handles (profile_id, instagram, goodreads)
values (pg_temp.seed_id(7), 'anna.liest.lyrik', 'Anna Becker'),
       (pg_temp.seed_id(2), 'clara.an.der.elbe', null)
on conflict (profile_id) do nothing;

-- Completed only if the database agrees nothing is missing; a typo in a weekend
-- title above fails the seed loudly instead of leaving a member off the map.
do $$
declare
  v_missing text;
begin
  select string_agg(d.email || ': ' || array_to_string(public.profile_missing(pg_temp.seed_id(d.n)), ', '), '; ')
    into v_missing
    from seed_members d
   where cardinality(public.profile_missing(pg_temp.seed_id(d.n))) > 0;
  if v_missing is not null then
    raise exception 'seed member incomplete: %', v_missing;
  end if;
end;
$$;

update public.profiles set completed_at = coalesce(completed_at, now())
 where id in (select pg_temp.seed_id(n) from seed_members);

-- -------------------------------------------------------------- connections
--
-- Every state the profile sheet's button has, from the dev account's side:
--   Johanna → Dev, pending            Dev sees `incoming` (Annehmen / Ablehnen)
--   Dev → Katharina, pending          Dev sees `requested` (Angefragt)
--   Dev ↔ Anna, accepted              Dev sees `connected` (Nachricht)
--   Mira → Dev, accepted              Dev sees `connected` (a second conversation)
--   Greta → Dev, declined by Dev      Dev sees `none`; signed in as Greta it
--                                     still reads `requested` (a decline is never shown)
-- Everybody else: `none`.

insert into public.connections (requester_id, addressee_id, status, responded_at) values
  (pg_temp.seed_id(3), pg_temp.seed_id(1), 'pending',  null),
  (pg_temp.seed_id(1), pg_temp.seed_id(8), 'pending',  null),
  (pg_temp.seed_id(1), pg_temp.seed_id(7), 'accepted', now() - interval '6 days'),
  (pg_temp.seed_id(12), pg_temp.seed_id(1), 'declined', now())
on conflict do nothing;

drop table seed_members;

-- ------------------------------------------------------------ conversations
--
-- The database opens a conversation for every accepted pair (with its
-- "Ihr seid jetzt verbunden." line). Two of them get a history, so the inbox
-- has rows to sort and the chat something to page through:
--   Dev ↔ Anna   twelve messages over five days, Anna's number shared (a
--                phone_share, from the range reserved for fiction, 030 23125…),
--                and her last line still unread by Dev.
--   Dev ↔ Mira   three messages two weeks ago, the last one Dev's, all read.
-- Anna's number is also stored as hers (member_phones), as if she had typed it.
--
-- Safe to run again on its own (it redefines seed_id): messages carry fixed
-- client_ids, and `on conflict do nothing` keeps what is there.

create or replace function pg_temp.seed_id(n integer) returns uuid language sql immutable as $$
  select ('de000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$;

insert into public.connections (requester_id, addressee_id, status, created_at, responded_at) values
  (pg_temp.seed_id(4), pg_temp.seed_id(1), 'accepted', now() - interval '16 days', now() - interval '15 days')
on conflict do nothing;

insert into public.member_phones (profile_id, phone) values (pg_temp.seed_id(7), '+493023125123')
on conflict (profile_id) do nothing;

create temporary table seed_messages (
  n         integer primary key,
  other     integer not null,       -- the demo member the dev account talks to
  from_dev  boolean not null,
  kind      text not null default 'text',
  body      text not null,
  ago       interval not null,
  unread    boolean not null default false
);

insert into seed_messages (n, other, from_dev, kind, body, ago, unread) values
  ( 1, 7, false, 'text', 'Hallo! Wie schön, dass wir uns jetzt hier schreiben können. Wie war deine Heimfahrt aus dem Schwarzwald?', '5 days 20 hours', false),
  ( 2, 7, true,  'text', 'Lang, aber mit Effi Briest im Zug gar nicht so schlecht.', '5 days 19 hours', false),
  ( 3, 7, false, 'text', 'Du hast es also wirklich angefangen!', '5 days 18 hours', false),
  ( 4, 7, true,  'text', 'Ja, ich bin bei Kapitel zwölf und schon ganz traurig.', '4 days 6 hours', false),
  ( 5, 7, false, 'text', 'Das wird nicht besser, ich warne dich.', '4 days 5 hours', false),
  ( 6, 7, true,  'text', 'Fährst du im Juni wieder mit zur Stille des Waldes?', '4 days 4 hours', false),
  ( 7, 7, false, 'text', 'Ja! Ich habe mich gestern angemeldet.', '3 days 8 hours', false),
  ( 8, 7, true,  'text', 'Wunderbar. Wollen wir zusammen mit dem Zug fahren?', '3 days 7 hours', false),
  ( 9, 7, false, 'text', 'Gern. Ich steige in Freiburg ein, du in Leipzig?', '3 days 6 hours', false),
  (10, 7, true,  'text', 'Genau. Ich schaue mir die Verbindungen an und melde mich.', '2 days 3 hours', false),
  (11, 7, false, 'phone_share', '+493023125123', '2 days 2 hours', false),
  (12, 7, false, 'text', 'Ruf einfach an, wenn du eine Verbindung gefunden hast.', '2 days 2 hours' - interval '1 minute', false),
  (13, 7, true,  'text', 'Mach ich. Bis bald!', '1 day 4 hours', false),
  (14, 7, false, 'text', 'Bringst du das Buch mit?', '2 hours', true),
  (21, 4, false, 'text', 'Hast du schon den neuen Zafón gelesen?', '14 days 3 hours', false),
  (22, 4, true,  'text', 'Noch nicht, aber er liegt schon auf dem Nachttisch.', '14 days 2 hours', false),
  (23, 4, true,  'text', 'Gern, bis dann!', '14 days 1 hour', false);

insert into public.messages (conversation_id, sender_id, kind, body, client_id, created_at, read_at)
select v.id,
       case when m.from_dev then pg_temp.seed_id(1) else pg_temp.seed_id(m.other) end,
       m.kind, m.body,
       ('5eed0000-0000-4000-8000-' || lpad(m.n::text, 12, '0'))::uuid,
       now() - m.ago,
       case when m.unread then null else now() - m.ago + interval '10 minutes' end
  from seed_messages m
  join public.connections c
    on least(c.requester_id, c.addressee_id) = least(pg_temp.seed_id(1), pg_temp.seed_id(m.other))
   and greatest(c.requester_id, c.addressee_id) = greatest(pg_temp.seed_id(1), pg_temp.seed_id(m.other))
   and c.status = 'accepted'
  join public.conversations v on v.connection_id = c.id
 order by m.n
on conflict (sender_id, client_id) do nothing;

-- A conversation opened today (the pair was connected before the history was
-- written) gets its first line moved before its first message.
update public.messages s
   set created_at = f.first_at - interval '1 hour'
  from (select conversation_id, min(created_at) as first_at
          from public.messages where kind <> 'system' group by conversation_id) f
 where s.conversation_id = f.conversation_id
   and s.kind = 'system'
   and s.created_at >= f.first_at
   and s.conversation_id in (select conversation_id from public.messages
                              where client_id::text like '5eed0000-0000-4000-8000-%');
update public.conversations v
   set created_at = least(v.created_at, s.created_at)
  from public.messages s
 where s.conversation_id = v.id and s.kind = 'system';

drop table seed_messages;

-- --------------------------------------------------------------------- Orga
--
-- The Orga tab's world (M5), from the members above:
--   nina@trappist.local   Nina Sommer, admin and the host (Gastgeberin), with a
--                         complete profile; she wrote to Dev as host (a host
--                         conversation, no connection), unread by Dev.
--   orga@trappist.local   an admin who never completes a profile, like the
--                         owner's own account: invisible to members, the Orga
--                         tab works for her all the same.
--   Sandra Klein          banned by Nina ten days ago (after Greta's report);
--                         her address may not sign up again.
-- dev@trappist.local stays a normal member.
-- Invite codes with usage (STILLE26 active and used by three, KUESTE26 new,
-- VOLUMNE16 used up and expired, AUSTEN25 revoked), four reports (three open,
-- one from a chat; Greta's about Sandra resolved), a few Protokoll lines.
--
-- Safe to run again on its own (it redefines seed_id): every insert is guarded.
-- Run as the database owner (no JWT), the only way roles and the host are set.

create or replace function pg_temp.seed_id(n integer) returns uuid language sql immutable as $$
  select ('de000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$;

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
values (pg_temp.seed_id(16), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
        'orga@trappist.local', '', now(), '{"provider":"email","providers":["email"]}',
        jsonb_build_object('invite_code', 'RETREAT26', 'terms_accepted', true), now(), now(), '', '', '', '')
on conflict (id) do nothing;

insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at)
values (gen_random_uuid(), pg_temp.seed_id(16), pg_temp.seed_id(16)::text, 'email',
        jsonb_build_object('sub', pg_temp.seed_id(16), 'email', 'orga@trappist.local', 'email_verified', true),
        now(), now())
on conflict do nothing;

update public.accounts set role = 'admin'
 where id in (pg_temp.seed_id(14), pg_temp.seed_id(16)) and role <> 'admin';
-- Nina hosts, unless this stack has a host already.
update public.accounts set is_host = true
 where id = pg_temp.seed_id(14) and not exists (select 1 from public.accounts where is_host);

-- ------------------------------------------------------------- invite codes

insert into public.invite_codes
  (code, label, max_uses, uses, expires_at, weekend_id, created_by, created_at, revoked_at, revoked_by)
select v.code, v.label, v.max_uses, v.uses, v.expires_at,
       (select w.id from public.weekends w where w.title = v.weekend order by w.created_at limit 1),
       pg_temp.seed_id(14), now() - v.age, v.revoked_at,
       case when v.revoked_at is not null then pg_temp.seed_id(14) end
  from (values
    ('STILLE26',  'Die Stille des Waldes', 20, 3, now() + interval '60 days',  'Die Stille des Waldes',
     interval '20 days', null::timestamptz),
    ('KUESTE26',  'Atem der Küste',        20, 0, now() + interval '120 days', 'Atem der Küste',
     interval '5 days', null),
    ('VOLUMNE16', 'Volumne 16',             2, 2, now() - interval '30 days',  'Volumne 16',
     interval '90 days', null),
    ('AUSTEN25',  'Ein Austen-Herbst',     15, 2, null,                        'Ein Austen-Herbst im Schwarzwald',
     interval '300 days', now() - interval '60 days'),
    -- Reusable for local signups that should arrive with a weekend (RETREAT26
    -- above has none: an Orga code). Redeemable in Profil bearbeiten too.
    ('WALD-LOKAL', 'Lokal: Die Stille des Waldes', 1000, 0, null,         'Die Stille des Waldes',
     interval '1 day', null)
  ) as v(code, label, max_uses, uses, expires_at, weekend, age, revoked_at)
on conflict (code) do nothing;

-- Who came in on which: "who joined with it" on the code's page.
update public.accounts a
   set invite_code_id = (select id from public.invite_codes where code = j.code)
  from (values (3, 'STILLE26'), (7, 'STILLE26'), (10, 'STILLE26'),
               (4, 'VOLUMNE16'), (8, 'VOLUMNE16'),
               (6, 'AUSTEN25'), (11, 'AUSTEN25')) as j(n, code)
 where a.id = pg_temp.seed_id(j.n);

-- ------------------------------------------------------------------ reports

-- Lena and Marie are connected (their conversation is where Lena's report
-- comes from); nobody can read it but the two of them.
insert into public.connections (requester_id, addressee_id, status, created_at, responded_at) values
  (pg_temp.seed_id(5), pg_temp.seed_id(9), 'accepted', now() - interval '10 days', now() - interval '9 days')
on conflict do nothing;

insert into public.reports (reporter_id, reported_id, reason, note, conversation_id, created_at, resolved_at, resolved_by)
select pg_temp.seed_id(r.reporter), pg_temp.seed_id(r.reported), r.reason, r.note,
       case when r.from_chat then (select v.id from public.conversations v
                                    where v.member_a = least(pg_temp.seed_id(r.reporter), pg_temp.seed_id(r.reported))
                                      and v.member_b = greatest(pg_temp.seed_id(r.reporter), pg_temp.seed_id(r.reported))
                                    limit 1) end,
       now() - r.age, case when r.resolved then now() - interval '10 days' end,
       case when r.resolved then pg_temp.seed_id(14) end
  from (values
    (5, 9, 'belaestigung', 'Sie schreibt mir jeden Abend, obwohl ich gesagt habe, dass ich gerade keine Zeit habe.',
     true, interval '1 day', false),
    (2, 10, 'spam', 'Hat mir nach dem ersten Hallo einen Link zu ihrem Lese-Coaching geschickt.',
     false, interval '5 hours', false),
    (8, 13, 'fake', null, false, interval '2 days', false),
    (12, 15, 'spam', 'Wirbt für ein Netzwerk-Marketing mit Büchern.', false, interval '12 days', true)
  ) as r(reporter, reported, reason, note, from_chat, age, resolved)
 where not exists (select 1 from public.reports x
                    where x.reporter_id = pg_temp.seed_id(r.reporter) and x.reported_id = pg_temp.seed_id(r.reported)
                      and x.reason = r.reason);

-- ---------------------------------------------------------------- the ban

update public.accounts
   set banned_at = now() - interval '10 days', banned_by = pg_temp.seed_id(14), ban_reason = 'Spam oder Werbung'
 where id = pg_temp.seed_id(15) and banned_at is null;
insert into public.banned_emails (email, banned_at, banned_by, member_id)
values ('sandra@trappist.local', now() - interval '10 days', pg_temp.seed_id(14), pg_temp.seed_id(15))
on conflict (email) do nothing;
update auth.users set banned_until = now() + interval '100 years'
 where id = pg_temp.seed_id(15) and banned_until is null;

-- ------------------------------------------------------------- Protokoll

insert into public.admin_log (at, actor_id, actor_label, action, target_id, target_label, detail)
select now() - l.age, pg_temp.seed_id(14), 'Nina Sommer', l.action, l.target_id, l.target_label, l.detail
  from (values
    (interval '300 days', 'invite_created', (select id from public.invite_codes where code = 'AUSTEN25'), 'AUSTEN25',
     '{"max_uses": 15}'::jsonb),
    (interval '60 days', 'invite_revoked', (select id from public.invite_codes where code = 'AUSTEN25'), 'AUSTEN25',
     '{}'::jsonb),
    (interval '20 days', 'invite_created', (select id from public.invite_codes where code = 'STILLE26'), 'STILLE26',
     '{"max_uses": 20}'::jsonb),
    (interval '10 days', 'report_resolved',
     (select id from public.reports where reported_id = pg_temp.seed_id(15) limit 1), 'Sandra Klein',
     '{"reason": "spam"}'::jsonb),
    (interval '10 days' - interval '1 minute', 'member_banned', pg_temp.seed_id(15), 'Sandra Klein',
     '{"reason": "Spam oder Werbung"}'::jsonb),
    (interval '5 days', 'invite_created', (select id from public.invite_codes where code = 'KUESTE26'), 'KUESTE26',
     '{"max_uses": 20}'::jsonb)
  ) as l(age, action, target_id, target_label, detail)
 where not exists (select 1 from public.admin_log where actor_id = pg_temp.seed_id(14));

-- --------------------------------------------- the host writes to Dev

insert into public.conversations (kind, member_a, member_b, created_at, last_message_at)
select 'host', least(pg_temp.seed_id(1), pg_temp.seed_id(14)), greatest(pg_temp.seed_id(1), pg_temp.seed_id(14)),
       now() - interval '1 day', now() - interval '1 day'
 where not exists (select 1 from public.conversations
                    where member_a = least(pg_temp.seed_id(1), pg_temp.seed_id(14))
                      and member_b = greatest(pg_temp.seed_id(1), pg_temp.seed_id(14)));

insert into public.messages (conversation_id, sender_id, kind, body, client_id, created_at)
select v.id, m.sender, m.kind, m.body, m.client_id, now() - m.age
  from public.conversations v
  cross join (values
    (null::uuid, 'system', 'host_opened', null::uuid, interval '1 day'),
    (pg_temp.seed_id(14), 'text',
     'Hallo Dev! Schön, dass du im Juni bei der Stille des Waldes dabei bist. Wenn du Fragen zur Anreise hast, schreib mir einfach hier.',
     '5eed0000-0000-4000-8000-000000000101'::uuid, interval '1 day' - interval '1 minute')
  ) as m(sender, kind, body, client_id, age)
 where v.kind = 'host'
   and v.member_a = least(pg_temp.seed_id(1), pg_temp.seed_id(14))
   and v.member_b = greatest(pg_temp.seed_id(1), pg_temp.seed_id(14))
   and not exists (select 1 from public.messages x where x.conversation_id = v.id and x.kind = m.kind);

-- ------------------------------------------------- Web Push (#18), local

-- Where the database hands push events over: the Edge Function `push` through
-- the stack's API gateway (as seen from the database container), and the
-- shared secret it checks. Local values only, nothing secret about them; the
-- function gets the same secret from `supabase functions serve --env-file`
-- (README, "Push notifications locally"). Production has its own (README,
-- "Production: enabling push").
select vault.create_secret('http://kong:8000/functions/v1/push', 'push_function_url')
 where not exists (select 1 from vault.secrets where name = 'push_function_url');
select vault.create_secret('local-push-webhook-secret', 'push_webhook_secret')
 where not exists (select 1 from vault.secrets where name = 'push_webhook_secret');
