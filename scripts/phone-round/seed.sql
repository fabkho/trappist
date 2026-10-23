-- Test members for the group chat, on top of supabase/seed.sql (scripts/phone-round.sh adds this file to a
-- throwaway copy of the config; the repo's config.toml never lists it). Written through the app's own
-- functions as the members, so what a phone sees is what the rules produce.
--
--   Ida Lehmann, Clara Weber, Mira Hoffmann, Lena Schmidt   the dev seed's members (…13, …02, …04, …05)
--   Berit Albrecht                                          new, complete (…b1)
--   all five connected to each other (accepted), and to Dev
--   Feed call „Wer liest mit?“  by Ida, joined by Berit and Clara; Ida has not made the group yet
--   group „Lesekreis Leipzig“   by Clara with Mira, Lena and Berit, a few messages of history
--   Orga/admin                  orga@trappist.local and nina@trappist.local (dev seed)

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
values ('de000000-0000-4000-8000-0000000000b1', '00000000-0000-0000-0000-000000000000',
        'authenticated', 'authenticated', 'berit@trappist.local', '', now(),
        '{"provider":"email","providers":["email"]}',
        jsonb_build_object('invite_code', 'RETREAT26', 'terms_accepted', true), now(), now(), '', '', '', '')
on conflict (id) do nothing;

insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at)
values (gen_random_uuid(), 'de000000-0000-4000-8000-0000000000b1', 'de000000-0000-4000-8000-0000000000b1', 'email',
        jsonb_build_object('sub', 'de000000-0000-4000-8000-0000000000b1', 'email', 'berit@trappist.local', 'email_verified', true),
        now(), now())
on conflict do nothing;

update public.profiles
   set name = 'Berit Albrecht', birth_date = '1996-04-12', city = 'Hannover', lat = 52.3759, lng = 9.7320,
       genres = array['romance', 'klassiker'], bio = 'Testmitglied für die Gruppen-Runde.'
 where id = 'de000000-0000-4000-8000-0000000000b1';
insert into public.books (profile_id, kind, position, title, author)
values ('de000000-0000-4000-8000-0000000000b1', 'top', 1, 'Emma', 'Jane Austen')
on conflict do nothing;
update public.profiles set completed_at = coalesce(completed_at, now())
 where id = 'de000000-0000-4000-8000-0000000000b1';

-- Everyone with everyone (and with Dev): accepted. A pair the seed left pending or declined becomes accepted.
create temporary table phone_ids (n text primary key, id uuid not null);
insert into phone_ids values
  ('ida',   'de000000-0000-4000-8000-000000000013'), ('clara', 'de000000-0000-4000-8000-000000000002'),
  ('mira',  'de000000-0000-4000-8000-000000000004'), ('lena',  'de000000-0000-4000-8000-000000000005'),
  ('berit', 'de000000-0000-4000-8000-0000000000b1'), ('dev',   'de000000-0000-4000-8000-000000000001');
-- The dev seed writes its ids as de000000-0000-4000-8000- plus the member's number, zero-padded to 12 digits.

insert into public.connections (requester_id, addressee_id, status, created_at, responded_at)
select a.id, b.id, 'accepted', now() - interval '3 days', now() - interval '3 days'
  from phone_ids a join phone_ids b on a.n < b.n
on conflict do nothing;
update public.connections c set status = 'accepted', responded_at = coalesce(c.responded_at, now()), withdrawn_at = null
 where c.status <> 'accepted'
   and c.requester_id in (select id from phone_ids) and c.addressee_id in (select id from phone_ids);

create function pg_temp.act_as(p_id uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;
-- As the dev seed writes history: a row in messages (the app's own insert path checks the rules the group has already passed).
create function pg_temp.say(p_conv uuid, p_who text, p_body text, p_n integer) returns void language plpgsql as $$
begin
  insert into public.messages (conversation_id, sender_id, kind, body, client_id)
  values (p_conv, (select id from phone_ids where n = p_who), 'text', p_body,
          ('5eed0000-0000-4000-8000-' || lpad(p_n::text, 12, '0'))::uuid);
end;
$$;
grant all on table phone_ids to public;

do $$
declare
  v_post uuid;
  v_conv uuid;
begin
  -- The call: Ida reads along-wanted, Berit and Clara join.
  perform pg_temp.act_as((select id from phone_ids where n = 'ida'));
  v_post := public.create_post('5eed0000-0000-4000-8000-0000000000a1', 'book', 'all',
    'Wer liest mit? Ich fange am Wochenende an.',
    null, null, jsonb_build_object('status', 'buddy', 'title', 'Stolz und Vorurteil', 'author', 'Jane Austen',
                                   'isbn', '9783423135153'));
  perform pg_temp.act_as((select id from phone_ids where n = 'berit'));
  perform public.join_book_read(v_post);
  perform pg_temp.act_as((select id from phone_ids where n = 'clara'));
  perform public.join_book_read(v_post);

  -- The hand-made group with history.
  perform pg_temp.act_as((select id from phone_ids where n = 'clara'));
  v_conv := public.create_group('Lesekreis Leipzig',
    (select array_agg(id) from phone_ids where n in ('mira', 'lena', 'berit')),
    '5eed0000-0000-4000-8000-0000000000a2');
  perform set_config('role', 'postgres', true);
  perform pg_temp.say(v_conv, 'clara', 'Willkommen im Lesekreis! 📚', 1);
  perform pg_temp.say(v_conv, 'mira',  'Ich habe schon drei Bücher auf dem Nachttisch.', 2);
  perform pg_temp.say(v_conv, 'lena',  'Welches fangen wir an?', 3);
  perform pg_temp.say(v_conv, 'berit', 'Wie wäre es mit etwas Leichtem für den Herbst?', 4);
  perform pg_temp.say(v_conv, 'clara', 'Ich schaue, was die Feed-Runde liest.', 5);
end;
$$;

drop table phone_ids;
