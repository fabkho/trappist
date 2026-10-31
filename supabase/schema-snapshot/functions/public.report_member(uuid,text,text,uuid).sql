CREATE OR REPLACE FUNCTION public.report_member(p_member uuid, p_reason text, p_note text DEFAULT NULL::text, p_conversation uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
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
  if not exists (select 1 from public.profiles where id = p_member) then
    raise exception 'report_member_unavailable' using errcode = 'check_violation';
  end if;
  if p_conversation is not null and not exists (
       select 1 from public.conversations v
        where v.id = p_conversation
          and v.member_a = least(v_uid, p_member)
          and v.member_b = greatest(v_uid, p_member)) then
    raise exception 'report_conversation_invalid' using errcode = 'check_violation';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('report_reporter:' || v_uid::text, 0));
  if (select count(*) from public.reports
       where reporter_id = v_uid and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'report_rate_limited' using errcode = 'check_violation';
  end if;

  insert into public.reports (reporter_id, reported_id, reason, note, conversation_id)
  values (v_uid, p_member, p_reason, v_note, p_conversation);
end;
$function$
;
