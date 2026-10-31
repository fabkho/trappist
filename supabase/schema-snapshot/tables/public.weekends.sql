create table public.weekends (
  id uuid default gen_random_uuid() not null,
  title text,
  starts_on date not null,
  ends_on date not null,
  location text not null,
  is_active boolean default true not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  volume integer
);

-- constraints
alter table public.weekends add constraint weekends_dates_ordered CHECK ((ends_on >= starts_on));
alter table public.weekends add constraint weekends_location_len CHECK (((char_length(location) >= 2) AND (char_length(location) <= 80)));
alter table public.weekends add constraint weekends_pkey PRIMARY KEY (id);
alter table public.weekends add constraint weekends_title_len CHECK (((title IS NULL) OR ((char_length(btrim(title)) >= 2) AND (char_length(btrim(title)) <= 80))));
alter table public.weekends add constraint weekends_volume_or_title CHECK (((volume IS NOT NULL) OR (title IS NOT NULL)));
alter table public.weekends add constraint weekends_volume_positive CHECK ((volume > 0));
alter table public.weekends add constraint weekends_volume_unique UNIQUE (volume);

-- indexes
CREATE INDEX weekends_active_starts_on_idx ON public.weekends USING btree (starts_on DESC) WHERE is_active;

-- row level security
alter table public.weekends enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.weekends to anon;
grant delete on table public.weekends to authenticated;
grant delete on table public.weekends to service_role;
grant insert on table public.weekends to anon;
grant insert on table public.weekends to authenticated;
grant insert on table public.weekends to service_role;
grant maintain on table public.weekends to anon;
grant maintain on table public.weekends to authenticated;
grant maintain on table public.weekends to service_role;
grant references on table public.weekends to anon;
grant references on table public.weekends to authenticated;
grant references on table public.weekends to service_role;
grant select on table public.weekends to anon;
grant select on table public.weekends to authenticated;
grant select on table public.weekends to service_role;
grant trigger on table public.weekends to anon;
grant trigger on table public.weekends to authenticated;
grant trigger on table public.weekends to service_role;
grant truncate on table public.weekends to anon;
grant truncate on table public.weekends to authenticated;
grant truncate on table public.weekends to service_role;
grant update on table public.weekends to anon;
grant update on table public.weekends to authenticated;
grant update on table public.weekends to service_role;
