-- Local development seed. Never runs against a hosted project.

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
-- and twelve demo members spread across Germany so the map is not empty. Sign
-- in with any of their addresses; the six-digit code lands in Mailpit
-- (http://127.0.0.1:54324). Inserted already confirmed, so the signup trigger
-- admits each straight away (account + profile, one RETREAT26 use). Not on
-- trappist.test, which the Vitest suite sweeps.
--
-- All of them are complete, the dev account included: she is on the map and
-- the map is open to her. To see the wizard, sign up a new member instead.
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
  (n, email, name, birth_year, city, lat, lng, genres, genre_other, bio, weekends, top_books, hate_books)
values
  (1, 'dev@trappist.local', 'Dev Testerin', 1990, 'Leipzig', 51.3397, 12.3731,
   array['klassiker'], null, 'Das Konto zum Ausprobieren. Liest alles, was die Tests hergeben.',
   array['Volumne 16', 'Die Stille des Waldes'],
   '[{"title":"Emma","author":"Jane Austen"},{"title":"Der Zauberberg","author":"Thomas Mann"}]', '[]'),
  (2, 'clara@trappist.local', 'Clara Weber', 1987, 'Hamburg', 53.5511, 9.9937,
   array['literarische-fiktion', 'klassiker'], null, 'Lese am liebsten an der Elbe, mit Tee und ohne Handy.',
   array['Meeresrauschen und Marguerite Duras', 'Atem der Küste'],
   '[{"title":"Middlemarch","author":"George Eliot"},{"title":"Die Wand","author":"Marlen Haushofer"}]',
   '[{"title":"Ulysses","author":"James Joyce"}]'),
  (3, 'johanna@trappist.local', 'Johanna Krüger', 1992, 'Berlin', 52.5200, 13.4050,
   array['romance', 'young-adult'], null, 'Buchhändlerin in Kreuzberg. Ich empfehle zu viel und bereue nichts.',
   array['Volumne 16', 'Die Stille des Waldes'],
   '[{"title":"Stolz und Vorurteil","author":"Jane Austen"},{"title":"Normale Menschen","author":"Sally Rooney"}]',
   '[{"title":"Der Alchimist","author":"Paulo Coelho"}]'),
  (4, 'mira@trappist.local', 'Mira Hoffmann', 1985, 'Berlin', 52.5200, 13.4050,
   array['krimi-thriller'], null, null,
   array['Volumne 16'],
   '[{"title":"Der Schatten des Windes","author":"Carlos Ruiz Zafón"}]', '[]'),
  (5, 'lena@trappist.local', 'Lena Schmidt', 1979, 'München', 48.1374, 11.5755,
   array['historischer-roman', 'biografie-memoir'], null, 'Bergwandern, Hörbücher und abends ein dickes Buch.',
   array['Wintermärchen im Allgäu', 'Grünes Herz der Alpen'],
   '[{"title":"Die Säulen der Erde","author":"Ken Follett"},{"title":"Becoming","author":"Michelle Obama"}]',
   '[{"title":"Shades of Grey","author":"E. L. James"}]'),
  (6, 'sophie@trappist.local', 'Sophie Wagner', 1995, 'Köln', 50.9375, 6.9603,
   array['fantasy-sf', 'andere'], 'Graphic Novels', 'Ich zeichne, was ich lese.',
   array['Ein Austen-Herbst im Schwarzwald'],
   '[{"title":"Der Herr der Ringe","author":"J. R. R. Tolkien"},{"title":"Die unendliche Geschichte","author":"Michael Ende"}]',
   '[]'),
  (7, 'anna@trappist.local', 'Anna Becker', 1983, 'Freiburg im Breisgau', 47.9990, 7.8421,
   array['lyrik', 'klassiker'], null, 'Lyrik zum Frühstück, Romane zum Abendessen.',
   array['Ein Austen-Herbst im Schwarzwald', 'Die Stille des Waldes'],
   '[{"title":"Effi Briest","author":"Theodor Fontane"}]',
   '[{"title":"Moby Dick","author":"Herman Melville"}]'),
  (8, 'katharina@trappist.local', 'Katharina Fischer', 1990, 'Dresden', 51.0504, 13.7373,
   array['sachbuch', 'literarische-fiktion'], null, 'Ärztin, Leserin, Gärtnerin. Meistens in dieser Reihenfolge.',
   array['Volumne 16'],
   '[{"title":"Unterleuten","author":"Juli Zeh"},{"title":"Eine kurze Geschichte der Menschheit","author":"Yuval Noah Harari"}]',
   '[]'),
  (9, 'marie@trappist.local', 'Marie Schulz', 1988, 'Münster', 51.9607, 7.6261,
   array['krimi-thriller', 'romance'], null, 'Fahrrad, Krimi, Kaffee.',
   array['Meeresrauschen und Marguerite Duras'],
   '[{"title":"Gone Girl","author":"Gillian Flynn"}]',
   '[{"title":"Faust","author":"Johann Wolfgang von Goethe"}]'),
  (10, 'paula@trappist.local', 'Paula Neumann', 1998, 'Bremen', 53.0793, 8.8017,
   array['young-adult', 'fantasy-sf'], null, 'Ich studiere Germanistik und lese trotzdem gern.',
   array['Atem der Küste'],
   '[{"title":"Das Lied der Krähen","author":"Leigh Bardugo"},{"title":"Momo","author":"Michael Ende"}]', '[]'),
  (11, 'helena@trappist.local', 'Helena Richter', 1962, 'Heidelberg', 49.3988, 8.6724,
   array['klassiker', 'biografie-memoir'], null, 'Lehrerin im Ruhestand. Endlich Zeit für die langen Bücher.',
   array['Stille Wasser am Bodensee', 'Ein Austen-Herbst im Schwarzwald'],
   '[{"title":"Anna Karenina","author":"Leo Tolstoi"},{"title":"Meine geniale Freundin","author":"Elena Ferrante"}]',
   '[{"title":"Der Fänger im Roggen","author":"J. D. Salinger"}]'),
  (12, 'greta@trappist.local', 'Greta Hansen', 1993, 'Kiel', 54.3233, 10.1228,
   array['literarische-fiktion'], null, 'Segeln im Sommer, lesen im Winter.',
   array['Meeresrauschen und Marguerite Duras', 'Atem der Küste'],
   '[{"title":"Mittagsstunde","author":"Dörte Hansen"}]', '[]'),
  (13, 'ida@trappist.local', 'Ida Lehmann', 1981, 'Nürnberg', 49.4521, 11.0767,
   array['historischer-roman', 'lyrik'], null, null,
   array['Grünes Herz der Alpen'],
   '[{"title":"Der Name der Rose","author":"Umberto Eco"}]',
   '[{"title":"Der Process","author":"Franz Kafka"}]');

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
   set name = d.name, birth_year = d.birth_year, city = d.city, lat = d.lat, lng = d.lng,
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
