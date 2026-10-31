create table public.books (
  id uuid default gen_random_uuid() not null,
  profile_id uuid not null,
  kind text not null,
  "position" smallint not null,
  title text not null,
  author text,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  cover text,
  isbn text,
  blurb text
);

-- constraints
alter table public.books add constraint books_author_len CHECK (((author IS NULL) OR ((char_length(author) >= 1) AND (char_length(author) <= 80))));
alter table public.books add constraint books_blurb_len CHECK (((blurb IS NULL) OR ((char_length(blurb) >= 1) AND (char_length(blurb) <= 2000))));
alter table public.books add constraint books_cover_path CHECK (((cover IS NULL) OR (cover ~ '^books/[0-9a-f]{32}\.(jpg|png|webp)$'::text)));
alter table public.books add constraint books_isbn_valid CHECK (((isbn IS NULL) OR (isbn ~ '^([0-9]{13}|[0-9]{9}[0-9Xx])$'::text)));
alter table public.books add constraint books_kind_known CHECK ((kind = ANY (ARRAY['top'::text, 'hate'::text, 'sub'::text])));
alter table public.books add constraint books_one_per_slot UNIQUE (profile_id, kind, "position");
alter table public.books add constraint books_pkey PRIMARY KEY (id);
alter table public.books add constraint books_position_range CHECK ((("position" >= 1) AND ("position" <= 10)));
alter table public.books add constraint books_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.books add constraint books_title_len CHECK (((char_length(title) >= 1) AND (char_length(title) <= 120)));

-- row level security
alter table public.books enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.books to authenticated;
grant delete on table public.books to service_role;
grant insert on table public.books to authenticated;
grant insert on table public.books to service_role;
grant maintain on table public.books to service_role;
grant references on table public.books to service_role;
grant select on table public.books to authenticated;
grant select on table public.books to service_role;
grant trigger on table public.books to service_role;
grant truncate on table public.books to service_role;
grant update on table public.books to authenticated;
grant update on table public.books to service_role;
