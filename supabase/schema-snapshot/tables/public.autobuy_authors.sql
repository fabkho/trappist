create table public.autobuy_authors (
  id uuid default gen_random_uuid() not null,
  profile_id uuid not null,
  "position" smallint not null,
  name text not null,
  ol_key text,
  top_work text,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);

-- constraints
alter table public.autobuy_authors add constraint autobuy_authors_pkey PRIMARY KEY (id);
alter table public.autobuy_authors add constraint autobuy_authors_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.autobuy_authors add constraint autobuy_name_len CHECK (((char_length(name) >= 1) AND (char_length(name) <= 120)));
alter table public.autobuy_authors add constraint autobuy_ol_key_shape CHECK (((ol_key IS NULL) OR (ol_key ~ '^OL[0-9]{1,12}A$'::text)));
alter table public.autobuy_authors add constraint autobuy_one_per_slot UNIQUE (profile_id, "position");
alter table public.autobuy_authors add constraint autobuy_position_range CHECK ((("position" >= 1) AND ("position" <= 10)));
alter table public.autobuy_authors add constraint autobuy_top_work_len CHECK (((top_work IS NULL) OR ((char_length(top_work) >= 1) AND (char_length(top_work) <= 200))));

-- row level security
alter table public.autobuy_authors enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.autobuy_authors to service_role;
grant insert on table public.autobuy_authors to service_role;
grant maintain on table public.autobuy_authors to service_role;
grant references on table public.autobuy_authors to service_role;
grant select on table public.autobuy_authors to authenticated;
grant select on table public.autobuy_authors to service_role;
grant trigger on table public.autobuy_authors to service_role;
grant truncate on table public.autobuy_authors to service_role;
grant update on table public.autobuy_authors to service_role;
