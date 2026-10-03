-- Reporting a member (spec 4.4, 4.6, §5; #20).
--
-- A member reports another with a reason (and, if she likes, a note and the
-- conversation it happened in); the organizer reads it. Nobody else ever does:
-- not the member who reported (she cannot read it back), not the member who was
-- reported (she never learns of it: no event, no row, no function says so).
--
--   report_member(id, reason, note, conversation)   files a report; 5 per 24 h.
--   admin_reports(include_resolved)                 the organizer's queue (M5
--                                                   builds the screen).
--
-- Reasons are keys the app words (web/app/data/safety.ts):
--   belaestigung  Belästigung
--   spam          Spam oder Werbung
--   unangemessen  Unangemessene Inhalte
--   fake          Falsches Profil
--   sonstiges     Etwas anderes

create table public.reports (
  id              uuid primary key default gen_random_uuid(),
  -- Null once the member who reported deletes her account: the report stays for
  -- the organizer, about the member it names, from nobody.
  reporter_id     uuid references public.profiles on delete set null,
  -- A report about a member goes with her account: there is nobody left to act on.
  reported_id     uuid not null references public.profiles on delete cascade,
  reason          text not null,
  note            text,
  conversation_id uuid references public.conversations on delete set null,
  created_at      timestamptz not null default now(),
  resolved_at     timestamptz,
  constraint reports_reason_known
    check (reason in ('belaestigung', 'spam', 'unangemessen', 'fake', 'sonstiges')),
  constraint reports_note_len check (note is null or char_length(note) between 1 and 1000),
  constraint reports_not_self check (reporter_id is distinct from reported_id)
);

comment on table public.reports is
  'A member reported another (spec 4.4, #20): reason (belaestigung | spam | unangemessen | fake | sonstiges), '
  'an optional note (≤ 1000), optionally the conversation it happened in. Written only by report_member(); '
  'read only by admins (admin_reports, or the table through RLS). Never by the reporter, never by the reported.';

create index reports_reporter_idx on public.reports (reporter_id, created_at desc);
create index reports_open_idx on public.reports (created_at desc) where resolved_at is null;

alter table public.reports enable row level security;

-- Supabase's defaults hand a new table to everyone. Admins read; nobody writes
-- except through report_member() (resolving is M5's, with its own function).
revoke all on public.reports from anon, authenticated;
grant select on public.reports to authenticated;

create policy reports_select_admin on public.reports
  for select to authenticated using (public.is_admin());

-- ------------------------------------------------------------ report_member

create or replace function public.report_member(
  p_member uuid,
  p_reason text,
  p_note text default null,
  p_conversation uuid default null)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_note text := nullif(btrim(coalesce(p_note, ''), E' \t\n\r'), '');
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_member is null or p_member = v_uid then
    raise exception 'report_self' using errcode = 'check_violation';
  end if;
  if p_reason is null
     or p_reason not in ('belaestigung', 'spam', 'unangemessen', 'fake', 'sonstiges') then
    raise exception 'report_reason_invalid' using errcode = 'check_violation';
  end if;
  if char_length(v_note) > 1000 then
    raise exception 'report_note_too_long' using errcode = 'check_violation';
  end if;
  -- Any member who exists, visible to her or not: she may report someone she
  -- has just blocked, or who blocked her (refusing would reveal that).
  if not exists (select 1 from public.profiles where id = p_member) then
    raise exception 'report_member_unavailable' using errcode = 'check_violation';
  end if;
  -- A conversation, if named, must be the one between the two of them (kept
  -- across a block, so blocking first and reporting after still works).
  if p_conversation is not null and not exists (
       select 1 from public.conversations v
         join public.connections c on c.id = v.connection_id
        where v.id = p_conversation
          and least(c.requester_id, c.addressee_id) = least(v_uid, p_member)
          and greatest(c.requester_id, c.addressee_id) = greatest(v_uid, p_member)) then
    raise exception 'report_conversation_invalid' using errcode = 'check_violation';
  end if;

  -- One report at a time per member, so the limit cannot be raced past.
  perform pg_advisory_xact_lock(hashtextextended('report_reporter:' || v_uid::text, 0));
  if (select count(*) from public.reports
       where reporter_id = v_uid and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'report_rate_limited' using errcode = 'check_violation';
  end if;

  insert into public.reports (reporter_id, reported_id, reason, note, conversation_id)
  values (v_uid, p_member, p_reason, v_note, p_conversation);
end;
$$;

comment on function public.report_member(uuid, text, text, uuid) is
  'The caller reports p_member (#20) with p_reason (belaestigung | spam | unangemessen | fake | sonstiges), '
  'an optional p_note (trimmed, ≤ 1000; blank is none) and optionally p_conversation (theirs). Returns '
  'nothing: she cannot read it back, and the reported member never learns of it. At most 5 per reporter per '
  '24 h. Raises report_self, report_reason_invalid, report_note_too_long, report_member_unavailable, '
  'report_conversation_invalid, report_rate_limited, not_signed_in.';

revoke all on function public.report_member(uuid, text, text, uuid) from public, anon;
grant execute on function public.report_member(uuid, text, text, uuid) to authenticated;

-- ------------------------------------------------------------ admin_reports

create or replace function public.admin_reports(p_include_resolved boolean default false)
returns table (
  id              uuid,
  reason          text,
  note            text,
  created_at      timestamptz,
  resolved_at     timestamptz,
  conversation_id uuid,
  reporter_id     uuid,
  reporter_name   text,
  reported_id     uuid,
  reported_name   text
)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
begin
  if not public.is_admin() then
    raise exception 'admin_only' using errcode = 'insufficient_privilege';
  end if;
  return query
    select r.id, r.reason, r.note, r.created_at, r.resolved_at, r.conversation_id,
           r.reporter_id, rp.name, r.reported_id, dp.name
      from public.reports r
      left join public.profiles rp on rp.id = r.reporter_id
      join public.profiles dp on dp.id = r.reported_id
     where p_include_resolved or r.resolved_at is null
     order by r.created_at desc, r.id;
end;
$$;

comment on function public.admin_reports(boolean) is
  'The organizer''s report queue (#20; the screen is M5): open reports newest first (resolved ones too with '
  'p_include_resolved), with both members'' names. reporter_id/reporter_name are null once the reporter has '
  'deleted her account. Raises admin_only for anyone but an admin.';

revoke all on function public.admin_reports(boolean) from public, anon;
grant execute on function public.admin_reports(boolean) to authenticated;
