create table public.recommended_books (
  profile_id uuid not null,
  title text not null,
  author text,
  cover text,
  isbn text,
  blurb text,
  note text,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);

-- constraints
alter table public.recommended_books add constraint recommended_books_author_len CHECK (((author IS NULL) OR ((char_length(author) >= 1) AND (char_length(author) <= 200))));
alter table public.recommended_books add constraint recommended_books_blurb_len CHECK (((blurb IS NULL) OR ((char_length(blurb) >= 1) AND (char_length(blurb) <= 2000))));
alter table public.recommended_books add constraint recommended_books_cover_path CHECK (((cover IS NULL) OR (cover ~ '^books/[0-9a-f]{32}\.(jpg|png|webp)$'::text)));
alter table public.recommended_books add constraint recommended_books_isbn_valid CHECK (((isbn IS NULL) OR (isbn ~ '^([0-9]{13}|[0-9]{9}[0-9Xx])$'::text)));
alter table public.recommended_books add constraint recommended_books_note_len CHECK (((note IS NULL) OR ((char_length(note) >= 1) AND (char_length(note) <= 200))));
alter table public.recommended_books add constraint recommended_books_pkey PRIMARY KEY (profile_id);
alter table public.recommended_books add constraint recommended_books_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.recommended_books add constraint recommended_books_title_len CHECK (((char_length(title) >= 1) AND (char_length(title) <= 200)));

-- row level security
alter table public.recommended_books enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.recommended_books to service_role;
grant insert on table public.recommended_books to service_role;
grant maintain on table public.recommended_books to service_role;
grant references on table public.recommended_books to service_role;
grant select on table public.recommended_books to authenticated;
grant select on table public.recommended_books to service_role;
grant trigger on table public.recommended_books to service_role;
grant truncate on table public.recommended_books to service_role;
grant update on table public.recommended_books to service_role;
