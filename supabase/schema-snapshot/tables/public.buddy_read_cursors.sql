create table public.buddy_read_cursors (
  chapter_id uuid not null,
  member_id uuid not null,
  last_read_at timestamp with time zone not null
);

-- constraints
alter table public.buddy_read_cursors add constraint buddy_read_cursors_chapter_id_fkey FOREIGN KEY (chapter_id) REFERENCES buddy_read_chapters(id) ON DELETE CASCADE;
alter table public.buddy_read_cursors add constraint buddy_read_cursors_member_id_fkey FOREIGN KEY (member_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.buddy_read_cursors add constraint buddy_read_cursors_pkey PRIMARY KEY (chapter_id, member_id);

-- indexes
CREATE INDEX buddy_read_cursors_member_idx ON public.buddy_read_cursors USING btree (member_id);

-- row level security
alter table public.buddy_read_cursors enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.buddy_read_cursors to service_role;
grant insert on table public.buddy_read_cursors to service_role;
grant maintain on table public.buddy_read_cursors to service_role;
grant references on table public.buddy_read_cursors to service_role;
grant select on table public.buddy_read_cursors to service_role;
grant trigger on table public.buddy_read_cursors to service_role;
grant truncate on table public.buddy_read_cursors to service_role;
grant update on table public.buddy_read_cursors to service_role;
