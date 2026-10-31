create table public.member_phones (
  profile_id uuid not null,
  phone text not null,
  updated_at timestamp with time zone default now() not null
);

-- constraints
alter table public.member_phones add constraint member_phones_e164 CHECK ((phone ~ '^\+[1-9][0-9]{6,14}$'::text));
alter table public.member_phones add constraint member_phones_pkey PRIMARY KEY (profile_id);
alter table public.member_phones add constraint member_phones_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE;

-- row level security
alter table public.member_phones enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.member_phones to service_role;
grant insert on table public.member_phones to service_role;
grant maintain on table public.member_phones to service_role;
grant references on table public.member_phones to service_role;
grant select on table public.member_phones to service_role;
grant trigger on table public.member_phones to service_role;
grant truncate on table public.member_phones to service_role;
grant update on table public.member_phones to service_role;
