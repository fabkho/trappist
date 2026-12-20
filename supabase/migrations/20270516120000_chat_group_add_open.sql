set lock_timeout = '3s';

-- Groups are open to every registered member (D1): a member may add anyone she may see both ways, not only her
-- accepted connections. Blocks stay symmetric-silent, and hidden, banned and unfinished profiles stay refused.
-- Internal; the caller is auth.uid().
create or replace function public.group_may_add(p_member uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select p_member is not null
     and coalesce(public.profile_is_complete(p_member), false)
     and not coalesce(public.is_banned(p_member), false)
     and not coalesce(public.profile_hidden(p_member), false)
     and coalesce(public.visible_between(auth.uid(), p_member), false)
     and coalesce(public.visible_between(p_member, auth.uid()), false);
$$;

-- The members the caller may add to a group: complete, not banned, not hidden, visible both ways, herself
-- excluded, ordered by name then id. A member call, not a visitor's.
create or replace function public.addable_members()
returns table (id uuid, name text, avatar_path text, updated_at timestamptz)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not public.profile_is_complete(v_uid) or public.is_banned(v_uid) then
    raise exception 'group_not_allowed' using errcode = 'check_violation';
  end if;
  if public.profile_hidden(v_uid) then
    raise exception 'group_member_hidden' using errcode = 'check_violation';
  end if;

  return query
  select p.id, p.name, p.avatar_path, p.updated_at
    from public.profiles p
   where p.id <> v_uid
     and public.profile_is_complete(p.id)
     and not public.is_banned(p.id)
     and not public.profile_hidden(p.id)
     and public.visible_between(v_uid, p.id)
     and public.visible_between(p.id, v_uid)
   order by p.name, p.id;
end;
$$;

revoke all on function public.addable_members() from public, anon;
grant execute on function public.addable_members() to authenticated;
