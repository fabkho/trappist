create table public.chat_groups (
  conversation_id uuid not null,
  title text not null,
  photo_path text,
  history text not null,
  created_by uuid,
  source_post_id uuid,
  book jsonb,
  entry_closed boolean default false not null,
  client_id uuid,
  created_at timestamp with time zone default now() not null,
  visibility text default 'private'::text not null,
  description text
);

-- constraints
alter table public.chat_groups add constraint chat_groups_book CHECK (((book IS NULL) OR ((jsonb_typeof(book) = 'object'::text) AND (((((book - 'title'::text) - 'author'::text) - 'cover'::text) - 'isbn'::text) = '{}'::jsonb) AND ((char_length((book ->> 'title'::text)) >= 1) AND (char_length((book ->> 'title'::text)) <= 200)) AND (((book ->> 'author'::text) IS NULL) OR ((char_length((book ->> 'author'::text)) >= 1) AND (char_length((book ->> 'author'::text)) <= 200))) AND (((book ->> 'cover'::text) IS NULL) OR ((book ->> 'cover'::text) ~ '^books/[0-9a-f]{32}\.(jpg|png|webp)$'::text)) AND (((book ->> 'isbn'::text) IS NULL) OR ((book ->> 'isbn'::text) ~ '^([0-9]{13}|[0-9]{9}[0-9Xx])$'::text)))));
alter table public.chat_groups add constraint chat_groups_client_once UNIQUE (created_by, client_id);
alter table public.chat_groups add constraint chat_groups_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE;
alter table public.chat_groups add constraint chat_groups_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.chat_groups add constraint chat_groups_description_len CHECK (((description IS NULL) OR ((char_length(description) >= 1) AND (char_length(description) <= 200))));
alter table public.chat_groups add constraint chat_groups_history CHECK ((history = ANY (ARRAY['all'::text, 'since_join'::text])));
alter table public.chat_groups add constraint chat_groups_pkey PRIMARY KEY (conversation_id);
alter table public.chat_groups add constraint chat_groups_public_shape CHECK (((visibility <> 'public'::text) OR ((source_post_id IS NULL) AND (book IS NULL) AND (history = 'all'::text) AND (description IS NOT NULL))));
alter table public.chat_groups add constraint chat_groups_source_post_id_fkey FOREIGN KEY (source_post_id) REFERENCES feed_book_posts(post_id) ON DELETE SET NULL;
alter table public.chat_groups add constraint chat_groups_source_post_id_key UNIQUE (source_post_id);
alter table public.chat_groups add constraint chat_groups_title_len CHECK (((char_length(title) >= 1) AND (char_length(title) <= 60)));
alter table public.chat_groups add constraint chat_groups_visibility CHECK ((visibility = ANY (ARRAY['private'::text, 'public'::text])));

-- indexes
CREATE UNIQUE INDEX chat_groups_photo_path_key ON public.chat_groups USING btree (photo_path) WHERE (photo_path IS NOT NULL);

-- row level security
alter table public.chat_groups enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.chat_groups to service_role;
grant insert on table public.chat_groups to service_role;
grant maintain on table public.chat_groups to service_role;
grant references on table public.chat_groups to service_role;
grant select on table public.chat_groups to service_role;
grant trigger on table public.chat_groups to service_role;
grant truncate on table public.chat_groups to service_role;
grant update on table public.chat_groups to service_role;
