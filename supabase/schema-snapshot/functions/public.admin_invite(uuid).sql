CREATE OR REPLACE FUNCTION public.admin_invite(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_result jsonb;
begin
  perform public.require_admin();
  select jsonb_build_object(
           'id', c.id, 'code', c.code, 'label', c.label, 'max_uses', c.max_uses, 'uses', c.uses,
           'remaining', greatest(c.max_uses - c.uses, 0), 'expires_at', c.expires_at,
           'weekend_id', c.weekend_id, 'weekend_title', public.weekend_name(w.title, w.volume),
           'revoked_at', c.revoked_at,
           'state', public.invite_state(c), 'created_at', c.created_at, 'created_by', c.created_by,
           'created_by_name', public.account_label(c.created_by),
           'joined', coalesce((
             select jsonb_agg(jsonb_build_object(
                      'member_id', a.id, 'name', p.name, 'email', u.email,
                      'avatar_path', p.avatar_path, 'updated_at', p.updated_at,
                      'joined_at', a.created_at, 'completed', p.completed_at is not null,
                      'banned', a.banned_at is not null)
                    order by a.created_at desc, a.id)
               from public.accounts a
               join auth.users u on u.id = a.id
               left join public.profiles p on p.id = a.id
              where a.invite_code_id = c.id), '[]'::jsonb),
           'redeemed', coalesce((
             select jsonb_agg(jsonb_build_object(
                      'member_id', a.id, 'name', p.name, 'email', u.email,
                      'avatar_path', p.avatar_path, 'updated_at', p.updated_at,
                      'joined_at', r.redeemed_at, 'completed', p.completed_at is not null,
                      'banned', a.banned_at is not null)
                    order by r.redeemed_at desc, a.id)
               from public.invite_redemptions r
               join public.accounts a on a.id = r.account_id
               join auth.users u on u.id = a.id
               left join public.profiles p on p.id = a.id
              where r.invite_code_id = c.id), '[]'::jsonb))
    into v_result
    from public.invite_codes c
    left join public.weekends w on w.id = c.weekend_id
   where c.id = p_id;

  if v_result is null then
    raise exception 'admin_invite_unavailable' using errcode = 'no_data_found';
  end if;
  return v_result;
end;
$function$
;
