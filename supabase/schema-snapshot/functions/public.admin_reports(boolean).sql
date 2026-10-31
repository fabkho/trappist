CREATE OR REPLACE FUNCTION public.admin_reports(p_include_resolved boolean DEFAULT false)
 RETURNS TABLE(id uuid, reason text, note text, created_at timestamp with time zone, resolved_at timestamp with time zone, conversation_id uuid, reporter_id uuid, reporter_name text, reported_id uuid, reported_name text, from_chat boolean, resolved_by uuid, resolved_by_name text, reporter_avatar_path text, reporter_updated_at timestamp with time zone, reported_avatar_path text, reported_updated_at timestamp with time zone, reported_banned boolean, from_post boolean, from_comment boolean, from_message boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  perform public.require_admin();
  return query
    select r.id, r.reason, r.note, r.created_at, r.resolved_at, r.conversation_id,
           r.reporter_id, rp.name, r.reported_id, dp.name,
           r.conversation_id is not null, r.resolved_by, public.account_label(r.resolved_by),
           rp.avatar_path, rp.updated_at, dp.avatar_path, dp.updated_at, public.is_banned(r.reported_id),
           coalesce(r.item_kind = 'post', false),
           coalesce(r.item_kind = 'comment', false),
           coalesce(r.item_kind = 'message', false)
      from public.reports r
      left join public.profiles rp on rp.id = r.reporter_id
      join public.profiles dp on dp.id = r.reported_id
     where p_include_resolved or r.resolved_at is null
     order by r.created_at desc, r.id;
end;
$function$
;
