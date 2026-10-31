create table public.screen_posters (
  title_key text not null,
  cover text,
  checked_at timestamp with time zone default now() not null
);

-- constraints
alter table public.screen_posters add constraint screen_posters_cover_path CHECK (((cover IS NULL) OR (cover ~ '^screens/[0-9a-f]{32}\.(jpg|png|webp)$'::text)));
alter table public.screen_posters add constraint screen_posters_key_len CHECK (((char_length(title_key) >= 1) AND (char_length(title_key) <= 120)));
alter table public.screen_posters add constraint screen_posters_pkey PRIMARY KEY (title_key);

-- row level security
alter table public.screen_posters enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.screen_posters to service_role;
grant insert on table public.screen_posters to service_role;
grant maintain on table public.screen_posters to service_role;
grant references on table public.screen_posters to service_role;
grant select on table public.screen_posters to service_role;
grant trigger on table public.screen_posters to service_role;
grant truncate on table public.screen_posters to service_role;
grant update on table public.screen_posters to service_role;
