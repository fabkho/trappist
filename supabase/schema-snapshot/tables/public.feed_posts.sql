create table public.feed_posts (
  id uuid default gen_random_uuid() not null,
  author_id uuid not null,
  kind text default 'text'::text not null,
  visibility text not null,
  body text,
  client_id uuid not null,
  created_at timestamp with time zone default now() not null,
  edited_at timestamp with time zone,
  pinned_at timestamp with time zone,
  pinned_by uuid,
  hidden_at timestamp with time zone,
  hidden_by uuid,
  hidden_reason text
);

-- constraints
alter table public.feed_posts add constraint feed_posts_author_id_fkey FOREIGN KEY (author_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.feed_posts add constraint feed_posts_body_len CHECK (((body IS NULL) OR (char_length(body) <= 2000)));
alter table public.feed_posts add constraint feed_posts_client_unique UNIQUE (author_id, client_id);
alter table public.feed_posts add constraint feed_posts_hidden_by_fkey FOREIGN KEY (hidden_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.feed_posts add constraint feed_posts_kind_known CHECK ((kind = ANY (ARRAY['text'::text, 'image'::text, 'poll'::text, 'book'::text])));
alter table public.feed_posts add constraint feed_posts_pin_all CHECK (((pinned_at IS NULL) OR (visibility = 'all'::text)));
alter table public.feed_posts add constraint feed_posts_pinned_by_fkey FOREIGN KEY (pinned_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.feed_posts add constraint feed_posts_pkey PRIMARY KEY (id);
alter table public.feed_posts add constraint feed_posts_poll_body CHECK (((kind <> 'poll'::text) OR (body IS NULL)));
alter table public.feed_posts add constraint feed_posts_reason_len CHECK (((hidden_reason IS NULL) OR (char_length(hidden_reason) <= 500)));
alter table public.feed_posts add constraint feed_posts_text_body CHECK (((kind <> 'text'::text) OR (COALESCE(char_length(body), 0) >= 1)));
alter table public.feed_posts add constraint feed_posts_visibility_known CHECK ((visibility = ANY (ARRAY['all'::text, 'friends'::text])));

-- indexes
CREATE INDEX feed_posts_author_idx ON public.feed_posts USING btree (author_id, created_at DESC);
CREATE INDEX feed_posts_created_idx ON public.feed_posts USING btree (created_at DESC, id DESC);
CREATE UNIQUE INDEX feed_posts_one_pin ON public.feed_posts USING btree ((true)) WHERE (pinned_at IS NOT NULL);

-- row level security
alter table public.feed_posts enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.feed_posts to service_role;
grant insert on table public.feed_posts to service_role;
grant maintain on table public.feed_posts to service_role;
grant references on table public.feed_posts to service_role;
grant select on table public.feed_posts to authenticated;
grant select on table public.feed_posts to service_role;
grant trigger on table public.feed_posts to service_role;
grant truncate on table public.feed_posts to service_role;
grant update on table public.feed_posts to service_role;
