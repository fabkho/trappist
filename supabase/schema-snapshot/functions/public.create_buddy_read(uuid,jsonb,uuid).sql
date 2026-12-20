CREATE OR REPLACE FUNCTION public.create_buddy_read(p_conversation uuid, p_book jsonb, p_client_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_book jsonb;
  v_read public.buddy_reads;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_client_id is null then
    raise exception 'buddy_read_client_id_required' using errcode = 'check_violation';
  end if;

  -- A retry after a lost answer: the same read, before any other rule.
  select * into v_read from public.buddy_reads b where b.created_by = v_uid and b.client_id = p_client_id;
  if found then
    if v_read.conversation_id <> p_conversation then
      raise exception 'buddy_read_client_id_reused' using errcode = 'unique_violation';
    end if;
    return v_read.id;
  end if;

  perform public.group_lock(p_conversation);
  if exists (select 1 from public.chat_groups g
              where g.conversation_id = p_conversation and g.visibility = 'public') then
    raise exception 'community_not_allowed' using errcode = 'check_violation';
  end if;
  v_role := public.group_active_role(p_conversation, v_uid);
  if v_role is null then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;
  if v_role <> 'admin' then
    raise exception 'group_not_admin' using errcode = 'check_violation';
  end if;
  v_book := public.buddy_book_clean(p_book);
  if (select count(*) from public.buddy_reads b where b.conversation_id = p_conversation and b.status = 'active') >= 3 then
    raise exception 'buddy_read_limit' using errcode = 'check_violation';
  end if;

  insert into public.buddy_reads (conversation_id, book_title, book_author, book_cover, book_isbn, created_by, client_id)
  values (p_conversation, v_book ->> 'title', v_book ->> 'author', v_book ->> 'cover', v_book ->> 'isbn', v_uid, p_client_id)
  returning id into v_id;
  perform public.buddy_read_started_line(p_conversation, v_uid, v_id);
  perform public.buddy_read_changed(v_id);
  return v_id;
end;
$function$
;
