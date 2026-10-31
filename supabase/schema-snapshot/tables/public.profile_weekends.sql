create table public.profile_weekends (
  profile_id uuid not null,
  weekend_id uuid not null,
  created_at timestamp with time zone default now() not null
);

-- constraints
alter table public.profile_weekends add constraint profile_weekends_pkey PRIMARY KEY (profile_id, weekend_id);
alter table public.profile_weekends add constraint profile_weekends_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.profile_weekends add constraint profile_weekends_weekend_id_fkey FOREIGN KEY (weekend_id) REFERENCES weekends(id) ON DELETE CASCADE;

-- indexes
CREATE INDEX profile_weekends_weekend_idx ON public.profile_weekends USING btree (weekend_id);

-- row level security
alter table public.profile_weekends enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.profile_weekends to service_role;
grant insert on table public.profile_weekends to service_role;
grant maintain on table public.profile_weekends to authenticated;
grant maintain on table public.profile_weekends to service_role;
grant references on table public.profile_weekends to service_role;
grant select on table public.profile_weekends to authenticated;
grant select on table public.profile_weekends to service_role;
grant trigger on table public.profile_weekends to service_role;
grant truncate on table public.profile_weekends to service_role;
grant update on table public.profile_weekends to service_role;
