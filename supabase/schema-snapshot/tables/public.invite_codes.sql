create table public.invite_codes (
  id uuid default gen_random_uuid() not null,
  code citext not null,
  label text,
  max_uses integer default 1 not null,
  uses integer default 0 not null,
  expires_at timestamp with time zone,
  created_by uuid,
  created_at timestamp with time zone default now() not null,
  weekend_id uuid,
  revoked_at timestamp with time zone,
  revoked_by uuid
);

-- constraints
alter table public.invite_codes add constraint invite_codes_code_key UNIQUE (code);
alter table public.invite_codes add constraint invite_codes_code_len CHECK (((char_length((code)::text) >= 4) AND (char_length((code)::text) <= 32)));
alter table public.invite_codes add constraint invite_codes_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.invite_codes add constraint invite_codes_max_uses_check CHECK ((max_uses > 0));
alter table public.invite_codes add constraint invite_codes_not_overused CHECK ((uses <= max_uses));
alter table public.invite_codes add constraint invite_codes_pkey PRIMARY KEY (id);
alter table public.invite_codes add constraint invite_codes_revoked_by_fkey FOREIGN KEY (revoked_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.invite_codes add constraint invite_codes_uses_check CHECK ((uses >= 0));
alter table public.invite_codes add constraint invite_codes_weekend_id_fkey FOREIGN KEY (weekend_id) REFERENCES weekends(id) ON DELETE SET NULL;

-- indexes
CREATE INDEX invite_codes_code_idx ON public.invite_codes USING btree (code);

-- row level security
alter table public.invite_codes enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.invite_codes to service_role;
grant insert on table public.invite_codes to service_role;
grant maintain on table public.invite_codes to service_role;
grant references on table public.invite_codes to service_role;
grant select on table public.invite_codes to service_role;
grant trigger on table public.invite_codes to service_role;
grant truncate on table public.invite_codes to service_role;
grant update on table public.invite_codes to service_role;
