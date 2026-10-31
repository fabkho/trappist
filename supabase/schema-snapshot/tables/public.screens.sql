create table public.screens (
  id uuid default gen_random_uuid() not null,
  profile_id uuid not null,
  "position" smallint not null,
  title text not null,
  kind text,
  tmdb_id integer,
  year smallint,
  poster text,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  tmdb_checked_at timestamp with time zone
);

-- constraints
alter table public.screens add constraint screens_checked_with_tmdb CHECK (((tmdb_id IS NULL) = (tmdb_checked_at IS NULL)));
alter table public.screens add constraint screens_kind_known CHECK (((kind IS NULL) OR (kind = ANY (ARRAY['movie'::text, 'tv'::text]))));
alter table public.screens add constraint screens_one_per_slot UNIQUE (profile_id, "position");
alter table public.screens add constraint screens_pkey PRIMARY KEY (id);
alter table public.screens add constraint screens_position_range CHECK ((("position" >= 1) AND ("position" <= 10)));
alter table public.screens add constraint screens_poster_path CHECK (((poster IS NULL) OR (poster ~ '^screens/[0-9a-f]{32}\.(jpg|png|webp)$'::text)));
alter table public.screens add constraint screens_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.screens add constraint screens_title_len CHECK (((char_length(title) >= 1) AND (char_length(title) <= 120)));
alter table public.screens add constraint screens_tmdb_id_range CHECK (((tmdb_id IS NULL) OR (tmdb_id > 0)));
alter table public.screens add constraint screens_tmdb_pair CHECK (((kind IS NULL) = (tmdb_id IS NULL)));
alter table public.screens add constraint screens_year_range CHECK (((year IS NULL) OR ((year >= 1850) AND (year <= 2200))));

-- row level security
alter table public.screens enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.screens to service_role;
grant insert on table public.screens to service_role;
grant maintain on table public.screens to service_role;
grant references on table public.screens to service_role;
grant select on table public.screens to authenticated;
grant select on table public.screens to service_role;
grant trigger on table public.screens to service_role;
grant truncate on table public.screens to service_role;
grant update on table public.screens to service_role;
