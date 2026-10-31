create table public.feed_book_posts (
  post_id uuid not null,
  status text not null,
  book_title text not null,
  book_author text,
  book_cover text,
  book_isbn text,
  book_blurb text,
  progress_page integer,
  page_count integer,
  rating smallint,
  verdict text,
  starts_on date,
  quote text,
  quote_page integer
);

-- constraints
alter table public.feed_book_posts add constraint feed_book_posts_author_len CHECK (((book_author IS NULL) OR ((char_length(book_author) >= 1) AND (char_length(book_author) <= 200))));
alter table public.feed_book_posts add constraint feed_book_posts_blurb_len CHECK (((book_blurb IS NULL) OR ((char_length(book_blurb) >= 1) AND (char_length(book_blurb) <= 2000))));
alter table public.feed_book_posts add constraint feed_book_posts_cover CHECK (((book_cover IS NULL) OR (book_cover ~ '^books/[0-9a-f]{32}\.(jpg|png|webp)$'::text)));
alter table public.feed_book_posts add constraint feed_book_posts_isbn CHECK (((book_isbn IS NULL) OR (book_isbn ~ '^([0-9]{13}|[0-9]{9}[0-9Xx])$'::text)));
alter table public.feed_book_posts add constraint feed_book_posts_pkey PRIMARY KEY (post_id);
alter table public.feed_book_posts add constraint feed_book_posts_post_id_fkey FOREIGN KEY (post_id) REFERENCES feed_posts(id) ON DELETE CASCADE;
alter table public.feed_book_posts add constraint feed_book_posts_progress CHECK ((((progress_page IS NULL) AND (page_count IS NULL)) OR ((status = 'reading'::text) AND COALESCE(((progress_page >= 1) AND (progress_page <= 10000)), false) AND ((page_count IS NULL) OR (((page_count >= 1) AND (page_count <= 10000)) AND (progress_page <= page_count))))));
alter table public.feed_book_posts add constraint feed_book_posts_quote CHECK ((((status = 'quote'::text) AND (quote IS NOT NULL) AND ((char_length(quote) >= 1) AND (char_length(quote) <= 400)) AND ((quote_page IS NULL) OR ((quote_page >= 1) AND (quote_page <= 10000)))) OR ((status <> 'quote'::text) AND (quote IS NULL) AND (quote_page IS NULL))));
alter table public.feed_book_posts add constraint feed_book_posts_rating CHECK ((((rating IS NULL) AND (verdict IS NULL)) OR ((status = 'finished'::text) AND ((rating IS NULL) OR ((rating >= 1) AND (rating <= 5))) AND ((verdict IS NULL) OR ((char_length(verdict) >= 1) AND (char_length(verdict) <= 140))))));
alter table public.feed_book_posts add constraint feed_book_posts_starts CHECK (((starts_on IS NULL) OR (status = 'buddy'::text)));
alter table public.feed_book_posts add constraint feed_book_posts_status CHECK ((status = ANY (ARRAY['reading'::text, 'finished'::text, 'next'::text, 'buddy'::text, 'quote'::text])));
alter table public.feed_book_posts add constraint feed_book_posts_title_len CHECK (((char_length(book_title) >= 1) AND (char_length(book_title) <= 200)));

-- row level security
alter table public.feed_book_posts enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.feed_book_posts to service_role;
grant insert on table public.feed_book_posts to service_role;
grant maintain on table public.feed_book_posts to service_role;
grant references on table public.feed_book_posts to service_role;
grant select on table public.feed_book_posts to service_role;
grant trigger on table public.feed_book_posts to service_role;
grant truncate on table public.feed_book_posts to service_role;
grant update on table public.feed_book_posts to service_role;
