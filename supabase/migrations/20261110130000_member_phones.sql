-- Sharing a phone number in a chat (spec 4.4, §5; #17).
--
-- There is no phone number on the profile. A member stores hers privately, in a
-- table nobody but the database reads (not even admins, not even herself
-- directly: she reads it back through own_phone()), and it reaches another
-- member only when she shares it into one conversation: share_phone() posts a
-- `phone_share` message carrying the number as it is at that moment. Per
-- conversation, never global; changing or removing the stored number later
-- does not touch what was shared, and never shares anything by itself.
--
--   set_phone(phone)                    stores (or, blank, removes) her number,
--                                       normalised to E.164 (German numbers to +49…).
--   own_phone()                         her stored number, or null.
--   share_phone(conversation, client_id) posts it into that conversation.

create table public.member_phones (
  profile_id uuid primary key references public.profiles on delete cascade,
  phone      text not null,
  updated_at timestamptz not null default now(),
  constraint member_phones_e164 check (phone ~ '^\+[1-9][0-9]{6,14}$')
);

comment on table public.member_phones is
  'A member''s own phone number (E.164), stored only so she can share it into a chat (share_phone). Never '
  'readable by any member or admin: she reads hers through own_phone(); others see it only as a phone_share '
  'message she sent them. Never part of profiles, map_members(), member_profile() or any view.';

alter table public.member_phones enable row level security;
-- No grant and no policy: nobody reaches the table but the functions below.
revoke all on public.member_phones from anon, authenticated;

-- ------------------------------------------------------------ normalise_phone

-- What a member types, as E.164, or null when it is no plausible number:
-- spaces, dashes, dots, slashes and brackets go; "(0)" after a country code
-- goes; 00 → +; a leading 0 is a German number (+49); +49 0… drops the 0.
create or replace function public.normalise_phone(p_input text)
returns text
language plpgsql
immutable
set search_path = public, pg_catalog
as $$
declare
  v text := coalesce(p_input, '');
begin
  v := replace(v, '(0)', '');
  v := regexp_replace(v, '[\s\-./()]', '', 'g');
  if v like '00%' then
    v := '+' || substr(v, 3);
  elsif v like '0%' then
    v := '+49' || substr(v, 2);
  end if;
  if v like '+490%' then
    v := '+49' || substr(v, 5);
  end if;
  if v !~ '^\+[1-9][0-9]{6,14}$' then
    return null;
  end if;
  -- A German number has at least a three-digit area code and a few digits more.
  if v like '+49%' and char_length(v) < 3 + 7 then
    return null;
  end if;
  return v;
end;
$$;

comment on function public.normalise_phone(text) is
  'A typed phone number as E.164, or null when it is not plausible: separators dropped, (0) dropped, '
  '00 → +, a leading 0 → +49, +490… → +49….';

revoke all on function public.normalise_phone(text) from public, anon;
grant execute on function public.normalise_phone(text) to authenticated;

-- ------------------------------------------------------------------ set_phone

create or replace function public.set_phone(p_phone text)
returns text
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_phone text;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  -- Blank: she no longer wants one stored. What she shared stays shared.
  if btrim(coalesce(p_phone, '')) = '' then
    delete from public.member_phones where profile_id = v_uid;
    return null;
  end if;

  v_phone := public.normalise_phone(p_phone);
  if v_phone is null then
    raise exception 'phone_invalid' using errcode = 'check_violation';
  end if;

  insert into public.member_phones (profile_id, phone)
  values (v_uid, v_phone)
  on conflict (profile_id) do update set phone = excluded.phone, updated_at = now();
  return v_phone;
end;
$$;

comment on function public.set_phone(text) is
  'Stores the caller''s phone number privately, normalised to E.164 (German numbers to +49…), and returns '
  'it; blank or null removes it (returns null). Shares nothing. Raises phone_invalid, not_signed_in.';

revoke all on function public.set_phone(text) from public, anon;
grant execute on function public.set_phone(text) to authenticated;

-- ------------------------------------------------------------------ own_phone

create or replace function public.own_phone()
returns text
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select phone from public.member_phones where profile_id = auth.uid();
$$;

comment on function public.own_phone() is
  'The caller''s own stored phone number (E.164), or null. Nobody else''s, ever.';

revoke all on function public.own_phone() from public, anon;
grant execute on function public.own_phone() to authenticated;

-- ---------------------------------------------------------------- share_phone

create or replace function public.share_phone(p_conversation uuid, p_client_id uuid)
returns public.messages
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_phone text;
  v_row public.messages;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  -- A retry of a share that went through returns it, even if she has since
  -- removed the number.
  select * into v_row from public.messages
   where sender_id = v_uid and client_id = p_client_id and kind = 'phone_share'
     and conversation_id = p_conversation;
  if found then
    return v_row;
  end if;

  select phone into v_phone from public.member_phones where profile_id = v_uid;
  if v_phone is null then
    -- Only for a conversation she may write into: nobody else learns from
    -- this whether she has a number stored.
    if public.conversation_partner(p_conversation) is null then
      raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
    end if;
    raise exception 'phone_missing' using errcode = 'check_violation';
  end if;

  return public.post_message(p_conversation, 'phone_share', v_phone, p_client_id);
end;
$$;

comment on function public.share_phone(uuid, uuid) is
  'Posts the caller''s stored number into p_conversation as a phone_share message (body = the number now, a '
  'snapshot) and returns it; only into that conversation. Idempotent on p_client_id, counted by the same '
  'limit as send_message. Raises phone_missing (nothing stored), message_conversation_unavailable, '
  'message_rate_limited, message_client_id_required, message_client_id_reused, not_signed_in.';

revoke all on function public.share_phone(uuid, uuid) from public, anon;
grant execute on function public.share_phone(uuid, uuid) to authenticated;
