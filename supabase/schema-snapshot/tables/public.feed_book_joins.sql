create table public.feed_book_joins (
  post_id uuid not null,
  account_id uuid not null,
  created_at timestamp with time zone default now() not null,
  chat_dismissed_at timestamp with time zone
);

-- constraints
alter table public.feed_book_joins add constraint feed_book_joins_account_id_fkey FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE;
alter table public.feed_book_joins add constraint feed_book_joins_pkey PRIMARY KEY (post_id, account_id);
alter table public.feed_book_joins add constraint feed_book_joins_post_id_fkey FOREIGN KEY (post_id) REFERENCES feed_book_posts(post_id) ON DELETE CASCADE;

-- indexes
CREATE INDEX feed_book_joins_account_idx ON public.feed_book_joins USING btree (account_id);

-- row level security
alter table public.feed_book_joins enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.feed_book_joins to service_role;
grant insert on table public.feed_book_joins to service_role;
grant maintain on table public.feed_book_joins to service_role;
grant references on table public.feed_book_joins to service_role;
grant select on table public.feed_book_joins to service_role;
grant trigger on table public.feed_book_joins to service_role;
grant truncate on table public.feed_book_joins to service_role;
grant update on table public.feed_book_joins to service_role;
