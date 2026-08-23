-- Local development seed. Never runs against a hosted project.

insert into public.invite_codes (code, label, max_uses, expires_at) values
  ('RETREAT26', 'Local dev — reusable',        100, null),
  ('MAI2026',   'Mai-Wochenende 2026',          10, now() + interval '90 days'),
  ('ONCE',      'Single use, for testing',        1, null),
  ('ABGELAUFEN','Expired, for testing',          10, now() - interval '1 day');
