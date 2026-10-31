create table public.buddy_read_marks (
  buddy_read_id uuid not null,
  member_id uuid not null,
  read_through smallint default 0 not null,
  updated_at timestamp with time zone default now() not null
);

-- constraints
alter table public.buddy_read_marks add constraint buddy_read_marks_buddy_read_id_fkey FOREIGN KEY (buddy_read_id) REFERENCES buddy_reads(id) ON DELETE CASCADE;
alter table public.buddy_read_marks add constraint buddy_read_marks_member_id_fkey FOREIGN KEY (member_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.buddy_read_marks add constraint buddy_read_marks_pkey PRIMARY KEY (buddy_read_id, member_id);
alter table public.buddy_read_marks add constraint buddy_read_marks_range CHECK (((read_through >= 0) AND (read_through <= 100)));

-- indexes
CREATE INDEX buddy_read_marks_member_idx ON public.buddy_read_marks USING btree (member_id);

-- row level security
alter table public.buddy_read_marks enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.buddy_read_marks to service_role;
grant insert on table public.buddy_read_marks to service_role;
grant maintain on table public.buddy_read_marks to service_role;
grant references on table public.buddy_read_marks to service_role;
grant select on table public.buddy_read_marks to service_role;
grant trigger on table public.buddy_read_marks to service_role;
grant truncate on table public.buddy_read_marks to service_role;
grant update on table public.buddy_read_marks to service_role;
