create table public.feed_comments (
  id uuid default gen_random_uuid() not null,
  post_id uuid not null,
  author_id uuid,
  parent_id uuid,
  reply_to_id uuid,
  body text,
  client_id uuid not null,
  created_at timestamp with time zone default now() not null,
  edited_at timestamp with time zone,
  deleted_at timestamp with time zone,
  hidden_at timestamp with time zone,
  hidden_by uuid,
  media_url text,
  media_width integer,
  media_height integer
);

-- constraints
alter table public.feed_comments add constraint feed_comments_author_id_fkey FOREIGN KEY (author_id) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.feed_comments add constraint feed_comments_body_shape CHECK ((((deleted_at IS NULL) AND (((COALESCE(char_length(body), 0) >= 1) AND (COALESCE(char_length(body), 0) <= 1000)) OR ((body IS NULL) AND (media_url IS NOT NULL)))) OR ((deleted_at IS NOT NULL) AND (body IS NULL) AND (media_url IS NULL))));
alter table public.feed_comments add constraint feed_comments_client_unique UNIQUE (author_id, client_id);
alter table public.feed_comments add constraint feed_comments_hidden_by_fkey FOREIGN KEY (hidden_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.feed_comments add constraint feed_comments_media_shape CHECK ((((media_url IS NULL) AND (media_width IS NULL) AND (media_height IS NULL)) OR ((char_length(media_url) <= 500) AND (media_url ~ '^https://static[0-9]*\.klipy\.com/[A-Za-z0-9._~%/+=?&-]+$'::text) AND ((media_width >= 1) AND (media_width <= 10000)) AND ((media_height >= 1) AND (media_height <= 10000)))));
alter table public.feed_comments add constraint feed_comments_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES feed_comments(id) ON DELETE CASCADE;
alter table public.feed_comments add constraint feed_comments_pkey PRIMARY KEY (id);
alter table public.feed_comments add constraint feed_comments_post_id_fkey FOREIGN KEY (post_id) REFERENCES feed_posts(id) ON DELETE CASCADE;
alter table public.feed_comments add constraint feed_comments_reply_to_id_fkey FOREIGN KEY (reply_to_id) REFERENCES feed_comments(id) ON DELETE SET NULL;

-- indexes
CREATE INDEX feed_comments_author_idx ON public.feed_comments USING btree (author_id);
CREATE INDEX feed_comments_parent_idx ON public.feed_comments USING btree (parent_id) WHERE (parent_id IS NOT NULL);
CREATE INDEX feed_comments_post_idx ON public.feed_comments USING btree (post_id, created_at);

-- row level security
alter table public.feed_comments enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.feed_comments to service_role;
grant insert on table public.feed_comments to service_role;
grant maintain on table public.feed_comments to service_role;
grant references on table public.feed_comments to service_role;
grant select on table public.feed_comments to service_role;
grant trigger on table public.feed_comments to service_role;
grant truncate on table public.feed_comments to service_role;
grant update on table public.feed_comments to service_role;
