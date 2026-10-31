create table public.banned_emails (
  email citext not null,
  banned_at timestamp with time zone default now() not null,
  banned_by uuid,
  member_id uuid
);

-- constraints
alter table public.banned_emails add constraint banned_emails_banned_by_fkey FOREIGN KEY (banned_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.banned_emails add constraint banned_emails_member_id_fkey FOREIGN KEY (member_id) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.banned_emails add constraint banned_emails_pkey PRIMARY KEY (email);

-- indexes
CREATE INDEX banned_emails_member_idx ON public.banned_emails USING btree (member_id);

-- row level security
alter table public.banned_emails enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.banned_emails to service_role;
grant insert on table public.banned_emails to service_role;
grant maintain on table public.banned_emails to service_role;
grant references on table public.banned_emails to service_role;
grant select on table public.banned_emails to service_role;
grant trigger on table public.banned_emails to service_role;
grant truncate on table public.banned_emails to service_role;
grant update on table public.banned_emails to service_role;
