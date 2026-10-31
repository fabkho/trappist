create table public.profile_handles (
  profile_id uuid not null,
  instagram text,
  goodreads text,
  updated_at timestamp with time zone default now() not null,
  reado text,
  tiktok text,
  fable text,
  bookie text
);

-- constraints
alter table public.profile_handles add constraint profile_handles_bookie_shape CHECK (((bookie IS NULL) OR ((char_length(bookie) <= 200) AND ((bookie ~ '^[A-Za-z0-9._-]{1,40}$'::text) OR (bookie ~* '^https://([a-z0-9-]+\.)*bookie\.de/[^/?#[:space:]]\S*$'::text)))));
alter table public.profile_handles add constraint profile_handles_fable_shape CHECK (((fable IS NULL) OR (fable ~ '^[a-z0-9_-]{1,70}-[0-9]{6,20}$'::text)));
alter table public.profile_handles add constraint profile_handles_goodreads_valid CHECK (((goodreads IS NULL) OR ((char_length(goodreads) >= 1) AND (goodreads_problem(goodreads) IS NULL))));
alter table public.profile_handles add constraint profile_handles_instagram_shape CHECK (((instagram IS NULL) OR ((instagram ~ '^[a-z0-9._]{1,30}$'::text) AND (instagram !~ '^\.|\.$|\.\.'::text))));
alter table public.profile_handles add constraint profile_handles_pkey PRIMARY KEY (profile_id);
alter table public.profile_handles add constraint profile_handles_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.profile_handles add constraint profile_handles_reado_shape CHECK (((reado IS NULL) OR (reado ~ '^[A-Za-z0-9._-]{1,40}$'::text)));
alter table public.profile_handles add constraint profile_handles_something CHECK (((instagram IS NOT NULL) OR (goodreads IS NOT NULL) OR (reado IS NOT NULL) OR (tiktok IS NOT NULL) OR (fable IS NOT NULL) OR (bookie IS NOT NULL)));
alter table public.profile_handles add constraint profile_handles_tiktok_shape CHECK (((tiktok IS NULL) OR ((tiktok ~ '^[a-z0-9._]{2,24}$'::text) AND (tiktok !~ '\.$'::text))));

-- row level security
alter table public.profile_handles enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.profile_handles to service_role;
grant insert on table public.profile_handles to service_role;
grant maintain on table public.profile_handles to service_role;
grant references on table public.profile_handles to service_role;
grant select on table public.profile_handles to service_role;
grant trigger on table public.profile_handles to service_role;
grant truncate on table public.profile_handles to service_role;
grant update on table public.profile_handles to service_role;
