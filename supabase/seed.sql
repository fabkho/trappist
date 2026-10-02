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

-- A ready-made member for clicking through the app locally: dev@trappist.local.
-- Sign in with the address; the six-digit code lands in Mailpit
-- (http://127.0.0.1:54324). Inserted already confirmed, so the signup trigger
-- admits her straight away (account + profile, one RETREAT26 use). Not on
-- trappist.test, which the Vitest suite sweeps.
--
-- GoTrue scans the token columns into Go strings, so they must be '' rather
-- than NULL, and the email identity row has to exist for code sign-in.
insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) values (
  'de000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'dev@trappist.local', '', now(),
  '{"provider":"email","providers":["email"]}',
  '{"invite_code":"RETREAT26","terms_accepted":true}',
  now(), now(), '', '', '', ''
);

insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at)
values (
  gen_random_uuid(), 'de000000-0000-4000-8000-000000000001',
  'de000000-0000-4000-8000-000000000001', 'email',
  '{"sub":"de000000-0000-4000-8000-000000000001","email":"dev@trappist.local","email_verified":true}',
  now(), now()
);
