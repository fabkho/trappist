create table public.buddy_reads (
  id uuid default gen_random_uuid() not null,
  conversation_id uuid not null,
  source_post_id uuid,
  book_title text not null,
  book_author text,
  book_cover text,
  book_isbn text,
  status text default 'active'::text not null,
  chapters_from text,
  created_by uuid,
  client_id uuid,
  created_at timestamp with time zone default clock_timestamp() not null,
  finished_at timestamp with time zone,
  archived_at timestamp with time zone
);

-- constraints
alter table public.buddy_reads add constraint buddy_reads_author_len CHECK (((book_author IS NULL) OR ((char_length(book_author) >= 1) AND (char_length(book_author) <= 200))));
alter table public.buddy_reads add constraint buddy_reads_chapters_from CHECK (((chapters_from IS NULL) OR (chapters_from = ANY (ARRAY['count'::text, 'pages'::text]))));
alter table public.buddy_reads add constraint buddy_reads_client_once UNIQUE (created_by, client_id);
alter table public.buddy_reads add constraint buddy_reads_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES chat_groups(conversation_id) ON DELETE CASCADE;
alter table public.buddy_reads add constraint buddy_reads_cover CHECK (((book_cover IS NULL) OR (book_cover ~ '^books/[0-9a-f]{32}\.(jpg|png|webp)$'::text)));
alter table public.buddy_reads add constraint buddy_reads_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.buddy_reads add constraint buddy_reads_isbn CHECK (((book_isbn IS NULL) OR (book_isbn ~ '^([0-9]{13}|[0-9]{9}[0-9Xx])$'::text)));
alter table public.buddy_reads add constraint buddy_reads_pkey PRIMARY KEY (id);
alter table public.buddy_reads add constraint buddy_reads_source_post_id_fkey FOREIGN KEY (source_post_id) REFERENCES feed_book_posts(post_id) ON DELETE SET NULL;
alter table public.buddy_reads add constraint buddy_reads_source_post_id_key UNIQUE (source_post_id);
alter table public.buddy_reads add constraint buddy_reads_status CHECK ((status = ANY (ARRAY['active'::text, 'finished'::text, 'archived'::text])));
alter table public.buddy_reads add constraint buddy_reads_title_len CHECK (((char_length(book_title) >= 1) AND (char_length(book_title) <= 200)));

-- indexes
CREATE INDEX buddy_reads_conversation_idx ON public.buddy_reads USING btree (conversation_id);
CREATE INDEX buddy_reads_created_by_idx ON public.buddy_reads USING btree (created_by);

-- row level security
alter table public.buddy_reads enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.buddy_reads to service_role;
grant insert on table public.buddy_reads to service_role;
grant maintain on table public.buddy_reads to service_role;
grant references on table public.buddy_reads to service_role;
grant select on table public.buddy_reads to service_role;
grant trigger on table public.buddy_reads to service_role;
grant truncate on table public.buddy_reads to service_role;
grant update on table public.buddy_reads to service_role;
