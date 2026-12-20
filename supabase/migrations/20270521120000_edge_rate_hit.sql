-- Per-member edge-function rate limits (ported from BetterReads' `edge_rate_hit`): the `klipy-gif`
-- function spends an upstream budget (KLIPY) on behalf of a member and holds each member to her
-- own minute. Service role only; members cannot read or write the counters.
--
-- Additive: a new table and a new function, no existing row is touched.

set lock_timeout = '3s';

create table public.edge_rate_limits (
  member_id    uuid not null references auth.users (id) on delete cascade,
  -- What is limited: 'klipy-gif'.
  bucket       text not null,
  window_start timestamptz not null default now(),
  hits         integer not null default 0,
  primary key (member_id, bucket),
  constraint edge_rate_limits_bucket_format check (bucket ~ '^[a-z][a-z-]{0,39}$')
);

comment on table public.edge_rate_limits is
  'Calls per member and edge function in the current window (see edge_rate_hit). Service role only.';

alter table public.edge_rate_limits enable row level security;
revoke all on public.edge_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on public.edge_rate_limits to service_role;

-- Counts one call of a member in a bucket and says whether it is within the limit
-- (true) or over it (false). A fixed window: the first call opens it, it restarts when
-- p_window_seconds have passed. One statement, so concurrent calls count one by one.
create function public.edge_rate_hit(p_member uuid, p_bucket text, p_limit integer, p_window_seconds integer)
returns boolean
language sql
volatile
set search_path = pg_catalog, public
as $$
  with hit as (
    insert into public.edge_rate_limits as r (member_id, bucket, window_start, hits)
    values (p_member, p_bucket, now(), 1)
    on conflict (member_id, bucket) do update
      set window_start = case
            when r.window_start <= now() - make_interval(secs => p_window_seconds) then now()
            else r.window_start
          end,
          hits = case
            when r.window_start <= now() - make_interval(secs => p_window_seconds) then 1
            else r.hits + 1
          end
    returning r.hits
  )
  select hits <= p_limit from hit
$$;

revoke all on function public.edge_rate_hit(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.edge_rate_hit(uuid, text, integer, integer) to service_role;
