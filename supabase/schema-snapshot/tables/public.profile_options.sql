create table public.profile_options (
  id uuid default gen_random_uuid() not null,
  kind text not null,
  key text not null,
  label text not null,
  "position" integer not null,
  retired_at timestamp with time zone,
  created_at timestamp with time zone default now() not null
);

-- constraints
alter table public.profile_options add constraint profile_options_key_not_andere CHECK ((key <> 'andere'::text));
alter table public.profile_options add constraint profile_options_key_shape CHECK (((key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text) AND (char_length(key) <= 60)));
alter table public.profile_options add constraint profile_options_key_unique UNIQUE (kind, key);
alter table public.profile_options add constraint profile_options_kind_known CHECK ((kind = ANY (ARRAY['genre'::text, 'drink'::text, 'hobby'::text])));
alter table public.profile_options add constraint profile_options_label_len CHECK (((label = btrim(label)) AND ((char_length(label) >= 1) AND (char_length(label) <= 40))));
alter table public.profile_options add constraint profile_options_pkey PRIMARY KEY (id);

-- row level security
alter table public.profile_options enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.profile_options to service_role;
grant insert on table public.profile_options to service_role;
grant maintain on table public.profile_options to service_role;
grant references on table public.profile_options to service_role;
grant select on table public.profile_options to authenticated;
grant select on table public.profile_options to service_role;
grant trigger on table public.profile_options to service_role;
grant truncate on table public.profile_options to service_role;
grant update on table public.profile_options to service_role;
