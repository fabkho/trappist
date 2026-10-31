create table public.matching_cache_meta (
  singleton boolean default true not null,
  built_version bigint default 0 not null,
  df jsonb default '{}'::jsonb not null,
  n integer default 0 not null,
  built_at timestamp with time zone
);

-- constraints
alter table public.matching_cache_meta add constraint matching_cache_meta_pkey PRIMARY KEY (singleton);
alter table public.matching_cache_meta add constraint matching_cache_meta_singleton_check CHECK (singleton);

-- row level security
alter table public.matching_cache_meta enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.matching_cache_meta to service_role;
grant insert on table public.matching_cache_meta to service_role;
grant maintain on table public.matching_cache_meta to service_role;
grant references on table public.matching_cache_meta to service_role;
grant select on table public.matching_cache_meta to service_role;
grant trigger on table public.matching_cache_meta to service_role;
grant truncate on table public.matching_cache_meta to service_role;
grant update on table public.matching_cache_meta to service_role;
