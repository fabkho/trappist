create table public.matching_cache_state (
  singleton boolean default true not null,
  version bigint default 1 not null
);

-- constraints
alter table public.matching_cache_state add constraint matching_cache_state_pkey PRIMARY KEY (singleton);
alter table public.matching_cache_state add constraint matching_cache_state_singleton_check CHECK (singleton);

-- row level security
alter table public.matching_cache_state enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.matching_cache_state to service_role;
grant insert on table public.matching_cache_state to service_role;
grant maintain on table public.matching_cache_state to service_role;
grant references on table public.matching_cache_state to service_role;
grant select on table public.matching_cache_state to service_role;
grant trigger on table public.matching_cache_state to service_role;
grant truncate on table public.matching_cache_state to service_role;
grant update on table public.matching_cache_state to service_role;
