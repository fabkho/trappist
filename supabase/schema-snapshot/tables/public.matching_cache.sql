create table public.matching_cache (
  id uuid not null,
  side matching_side not null
);

-- constraints
alter table public.matching_cache add constraint matching_cache_id_fkey FOREIGN KEY (id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.matching_cache add constraint matching_cache_pkey PRIMARY KEY (id);

-- row level security
alter table public.matching_cache enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.matching_cache to service_role;
grant insert on table public.matching_cache to service_role;
grant maintain on table public.matching_cache to service_role;
grant references on table public.matching_cache to service_role;
grant select on table public.matching_cache to service_role;
grant trigger on table public.matching_cache to service_role;
grant truncate on table public.matching_cache to service_role;
grant update on table public.matching_cache to service_role;
