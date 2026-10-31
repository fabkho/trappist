create table public.feed_poll_options (
  id uuid default gen_random_uuid() not null,
  post_id uuid not null,
  "position" smallint not null,
  label text,
  book_title text,
  book_author text,
  book_cover text
);

-- constraints
alter table public.feed_poll_options add constraint feed_poll_options_book_len CHECK (((book_title IS NULL) OR (((char_length(book_title) >= 1) AND (char_length(book_title) <= 200)) AND ((book_author IS NULL) OR ((char_length(book_author) >= 1) AND (char_length(book_author) <= 200))))));
alter table public.feed_poll_options add constraint feed_poll_options_book_only CHECK (((label IS NULL) OR ((book_author IS NULL) AND (book_cover IS NULL))));
alter table public.feed_poll_options add constraint feed_poll_options_cover CHECK (((book_cover IS NULL) OR (book_cover ~ '^books/[0-9a-f]{32}\.(jpg|png|webp)$'::text)));
alter table public.feed_poll_options add constraint feed_poll_options_label_len CHECK (((label IS NULL) OR ((char_length(label) >= 1) AND (char_length(label) <= 120))));
alter table public.feed_poll_options add constraint feed_poll_options_of_poll UNIQUE (id, post_id);
alter table public.feed_poll_options add constraint feed_poll_options_one_kind CHECK (((label IS NOT NULL) <> (book_title IS NOT NULL)));
alter table public.feed_poll_options add constraint feed_poll_options_pkey PRIMARY KEY (id);
alter table public.feed_poll_options add constraint feed_poll_options_place UNIQUE (post_id, "position");
alter table public.feed_poll_options add constraint feed_poll_options_position CHECK ((("position" >= 0) AND ("position" <= 5)));
alter table public.feed_poll_options add constraint feed_poll_options_post_id_fkey FOREIGN KEY (post_id) REFERENCES feed_polls(post_id) ON DELETE CASCADE;

-- row level security
alter table public.feed_poll_options enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.feed_poll_options to service_role;
grant insert on table public.feed_poll_options to service_role;
grant maintain on table public.feed_poll_options to service_role;
grant references on table public.feed_poll_options to service_role;
grant select on table public.feed_poll_options to service_role;
grant trigger on table public.feed_poll_options to service_role;
grant truncate on table public.feed_poll_options to service_role;
grant update on table public.feed_poll_options to service_role;
