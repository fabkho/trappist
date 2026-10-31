create table public.buddy_read_chapters (
  id uuid default gen_random_uuid() not null,
  buddy_read_id uuid not null,
  "position" smallint not null,
  kind text default 'chapter'::text not null,
  title text not null,
  start_page integer,
  end_page integer
);

-- constraints
alter table public.buddy_read_chapters add constraint buddy_read_chapters_buddy_read_id_fkey FOREIGN KEY (buddy_read_id) REFERENCES buddy_reads(id) ON DELETE CASCADE;
alter table public.buddy_read_chapters add constraint buddy_read_chapters_kind CHECK ((kind = ANY (ARRAY['chapter'::text, 'end'::text])));
alter table public.buddy_read_chapters add constraint buddy_read_chapters_pages CHECK ((((start_page IS NULL) = (end_page IS NULL)) AND ((start_page IS NULL) OR (((start_page >= 1) AND (start_page <= 10000)) AND ((end_page >= start_page) AND (end_page <= 10000))))));
alter table public.buddy_read_chapters add constraint buddy_read_chapters_pkey PRIMARY KEY (id);
alter table public.buddy_read_chapters add constraint buddy_read_chapters_position CHECK ((("position" >= 1) AND ("position" <= 101)));
alter table public.buddy_read_chapters add constraint buddy_read_chapters_position_once UNIQUE (buddy_read_id, "position") DEFERRABLE INITIALLY DEFERRED;
alter table public.buddy_read_chapters add constraint buddy_read_chapters_title_len CHECK (((char_length(title) >= 1) AND (char_length(title) <= 120)));

-- indexes
CREATE UNIQUE INDEX buddy_read_chapters_one_end_idx ON public.buddy_read_chapters USING btree (buddy_read_id) WHERE (kind = 'end'::text);

-- row level security
alter table public.buddy_read_chapters enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.buddy_read_chapters to service_role;
grant insert on table public.buddy_read_chapters to service_role;
grant maintain on table public.buddy_read_chapters to service_role;
grant references on table public.buddy_read_chapters to service_role;
grant select on table public.buddy_read_chapters to service_role;
grant trigger on table public.buddy_read_chapters to service_role;
grant truncate on table public.buddy_read_chapters to service_role;
grant update on table public.buddy_read_chapters to service_role;
