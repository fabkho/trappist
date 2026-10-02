-- Let a trusted server-side context set a role (#33).
--
-- The guard used to allow a role change only when `is_admin()` was true. That
-- resolves through `auth.uid()`, which is null outside a request, so a
-- migration, psql, the SQL editor and a service_role call were all refused and
-- no first admin could ever exist.
--
-- What makes a caller untrusted is not the absence of a user but the presence
-- of a member's or visitor's token. PostgREST sets `request.jwt.claims` from a
-- verified JWT on every request, and that setting stays in place inside
-- security-definer functions, so checking the claimed role holds even if a
-- future RPC runs as the table owner. `current_user` would not: inside such a
-- function it is the owner, and the guard would wave the member through.
--
-- Trusted, may set any role:
--   * no JWT at all: migrations, psql, the SQL editor (all run as postgres)
--   * a service_role JWT: Edge Functions and admin scripts with the secret key
-- Untrusted unless they are an admin:
--   * any other JWT, in practice `anon` and `authenticated`, and one without a role

create or replace function public.forbid_role_self_escalation()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
declare
  claims jsonb := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  -- coalesce: claims without a role key would otherwise make this NULL, and
  -- `not NULL` would skip the check below.
  trusted boolean := claims is null or coalesce(claims ->> 'role' = 'service_role', false);
begin
  if new.role is distinct from old.role
     and not trusted
     and not public.is_admin() then
    raise exception 'role_change_forbidden' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

comment on function public.forbid_role_self_escalation() is
  'Blocks role changes from anon/authenticated requests unless the caller is an admin. '
  'Server-side contexts without a JWT, and service_role, may set roles; this is how the first admin is made (README).';
