-- Owner decision (2026-10-23): the Orga sees only numbers about groups and buddy reads, no group names (docs/plans/groups.md, D7).
--
--   admin_report(uuid)       the reported group message no longer carries group_name (nothing else of the group did)
--   chapter_label(uuid)      a chapter comment's report excerpt names the chapter („Kapitel 7“, „Das ganze Buch“), not the book
--   admin_hide_message / admin_unhide_message   the Protokoll line no longer carries the group's name
--   admin_group_stats()      the counts: groups, groups of the last 30 days, buddy reads started and finished. Nothing else.
--
-- Every function that is created again starts from its body on main (20270507120000, 20270509120000); the changes are made to
-- the live body with replace(), which fails the migration when the text it looks for is not there.

set lock_timeout = '3s';
set statement_timeout = '60s';

-- ------------------------------------------------------------------ the report names no group

do $$
declare
  v_def text := pg_get_functiondef('public.admin_report(uuid)'::regprocedure);
  v_new text;
begin
  v_new := replace(v_def, E'                                  ''group_name'', g.title,\n', '');
  if v_new = v_def then
    raise exception 'admin_report: group_name was not found';
  end if;
  v_def := v_new;
  v_new := replace(v_def, E'    left join public.chat_groups g on g.conversation_id = r.conversation_id\n', '');
  if v_new = v_def then
    raise exception 'admin_report: the group join was not found';
  end if;
  execute v_new;
end;
$$;

comment on function public.admin_report(uuid) is
  'One report: reason, note, created_at, from_chat (never the chat itself), from_post and post {id, excerpt (the '
  'text when she reported it), body (now; a poll: the question and the options; a book post: the book, passage, verdict and words; null once deleted), visibility, created_at, edited_at, hidden, pinned, '
  'deleted, images [{path, width, height, kind}] (read through signed URLs while the report is open)}, '
  'from_comment and comment {id, post_id, excerpt, body (null once deleted), media_url (her GIF at KLIPY), '
  'created_at, edited_at, hidden, deleted} (a report about a friends-only post or a comment under one reaches the '
  'Orga only like this), resolved_at, resolved_by (+ name), reporter {id, name, avatar_path, updated_at} or null (she '
  'deleted her account), reported {id, name, avatar_path, updated_at, banned, reports}. Raises '
  'admin_report_unavailable, admin_only. from_message and message {id, excerpt (the words when she reported it), '
  'created_at, hidden, deleted}: a report about one group message reaches the Orga only like this (D7), '
  'nothing else of the group, not even its name.';

-- „Kapitel 7“ / „Das ganze Buch“: what a report's excerpt says about where a comment was. No book title (the Orga reads numbers, not names).
create or replace function public.chapter_label(p_chapter uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select case when c.kind = 'end' then 'Das ganze Buch' else 'Kapitel ' || c.position end
    from public.buddy_read_chapters c
   where c.id = p_chapter;
$$;

-- The reports already filed: the book title leaves the first line of a chapter comment's excerpt.
update public.reports r
   set excerpt = regexp_replace(r.excerpt, '^(Kapitel [0-9]+|Das ganze Buch), [^\n]*', '\1')
 where r.item_kind = 'message'
   and r.excerpt ~ '^(Kapitel [0-9]+|Das ganze Buch), [^\n]*(\n|$)';

-- ------------------------------------------------------------------ the Protokoll names no group

do $$
declare
  v_fn text;
  v_def text;
  v_new text;
begin
  foreach v_fn in array array['public.admin_hide_message(uuid)', 'public.admin_unhide_message(uuid)'] loop
    v_def := pg_get_functiondef(v_fn::regprocedure);
    v_new := replace(v_def, $a$jsonb_build_object('group', v_group)$a$, $b$'{}'::jsonb$b$);
    if v_new = v_def then
      raise exception '%: the group in the log line was not found', v_fn;
    end if;
    execute v_new;
  end loop;
end;
$$;

update public.admin_log set detail = detail - 'group' where action in ('message_hidden', 'message_unhidden') and detail ? 'group';

-- ------------------------------------------------------------------ the numbers

create or replace function public.admin_group_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
begin
  perform public.require_admin();
  -- Existing groups and reads only: a deleted group takes its reads with it, and nothing keeps a count of it.
  return jsonb_build_object(
    'groups', (select count(*)::int from public.chat_groups),
    'groups_last_30_days', (select count(*)::int from public.chat_groups g where g.created_at >= now() - interval '30 days'),
    'buddy_reads_started', (select count(*)::int from public.buddy_reads),
    'buddy_reads_finished', (select count(*)::int from public.buddy_reads b where b.finished_at is not null));
end;
$$;

comment on function public.admin_group_stats() is
  'The Orga''s numbers about groups: {groups, groups_last_30_days, buddy_reads_started, buddy_reads_finished}, all of the groups '
  'that exist (a deleted group is gone with its reads); a read is finished when it was marked so (archived after finishing too). '
  'Counts only: no name, no id, no row per group. Raises admin_only.';

revoke all on function public.admin_group_stats() from public, anon;
grant execute on function public.admin_group_stats() to authenticated;
