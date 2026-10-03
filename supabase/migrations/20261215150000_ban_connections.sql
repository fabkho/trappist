-- A ban and the connection functions (M5, #25).
--
-- A ban keeps her rows, pending requests included (it is reversible), so the
-- two connection functions that look a row up by itself learn the visibility
-- rule too: across a ban the pair reads `none`, as across a block, and a
-- request from a banned member cannot be answered (it reads as not there).
-- Withdrawing one's own request stays possible.

create or replace function public.connection_state(p_other uuid)
returns table (state text, connection_id uuid)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.connections;
  v_state text;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  if not public.blocked_between(v_uid, p_other)
     and not public.is_banned(v_uid) and not public.is_banned(p_other) then
    select * into v_row from public.connections c
     where least(c.requester_id, c.addressee_id) = least(v_uid, p_other)
       and greatest(c.requester_id, c.addressee_id) = greatest(v_uid, p_other);
  end if;

  v_state := public.connection_view(v_row, v_uid);
  state := v_state;
  connection_id := case when v_state = 'none' then null else v_row.id end;
  return next;
end;
$$;

comment on function public.connection_state(uuid) is
  'The caller''s connection with p_other, as she sees it: none | requested (she asked, waiting) | incoming '
  '(she was asked, waiting) | connected; connection_id is null for none. A declined request reads as '
  'requested to the member who asked and as none to the member who declined; across a block (#19), either '
  'way, or a ban (M5) it is none. Always exactly one row.';

create or replace function public.respond_connection(p_id uuid, p_accept boolean)
returns text
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.connections;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_accept is null then
    raise exception 'connection_answer_required' using errcode = 'check_violation';
  end if;

  select * into v_row from public.connections where id = p_id for update;
  -- Not hers to answer, or from somebody she cannot see (banned), reads the
  -- same as not there.
  if not found or v_row.addressee_id <> v_uid or not public.visible_between(v_uid, v_row.requester_id) then
    raise exception 'connection_not_found' using errcode = 'no_data_found';
  end if;
  if v_row.status <> 'pending' then
    raise exception 'connection_not_pending' using errcode = 'check_violation';
  end if;

  update public.connections
     set status = case when p_accept then 'accepted' else 'declined' end,
         responded_at = now()
   where id = p_id;

  return case when p_accept then 'connected' else 'none' end;
end;
$$;
