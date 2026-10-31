create table public.messages (
  id uuid default gen_random_uuid() not null,
  conversation_id uuid not null,
  sender_id uuid,
  kind text default 'text'::text not null,
  body text not null,
  client_id uuid,
  created_at timestamp with time zone default clock_timestamp() not null,
  read_at timestamp with time zone,
  media_kind text,
  media_path text,
  media_width integer,
  media_height integer,
  media_url text,
  media_duration_ms integer,
  media_peaks smallint[],
  reply_to uuid,
  actor_id uuid,
  subject_id uuid,
  book jsonb,
  hidden_at timestamp with time zone,
  hidden_by uuid,
  chapter_id uuid,
  spoiler boolean default false not null,
  buddy_read_id uuid
);

-- constraints
alter table public.messages add constraint messages_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.messages add constraint messages_book_shape CHECK ((((kind = 'book'::text) = (book IS NOT NULL)) AND ((book IS NULL) OR message_book_valid(book)) AND ((kind <> 'book'::text) OR (char_length(body) <= 2000))));
alter table public.messages add constraint messages_buddy_read_id_fkey FOREIGN KEY (buddy_read_id) REFERENCES buddy_reads(id) ON DELETE CASCADE;
alter table public.messages add constraint messages_buddy_read_line CHECK (((buddy_read_id IS NULL) OR ((kind = 'system'::text) AND (body = 'buddy_read_started'::text))));
alter table public.messages add constraint messages_chapter_id_fkey FOREIGN KEY (chapter_id) REFERENCES buddy_read_chapters(id) ON DELETE CASCADE;
alter table public.messages add constraint messages_chapter_kinds CHECK (((chapter_id IS NULL) OR ((kind <> 'system'::text) AND ((sender_id IS NULL) OR (kind = 'text'::text) OR ((kind = 'media'::text) AND (((media_kind = 'image'::text) AND (media_path IS NOT NULL)) OR ((media_kind = 'gif'::text) AND (media_url IS NOT NULL)))) OR ((kind = 'book'::text) AND ((book ->> 'status'::text) = 'quote'::text))))));
alter table public.messages add constraint messages_client_id CHECK (((kind = 'system'::text) OR (client_id IS NOT NULL)));
alter table public.messages add constraint messages_client_once UNIQUE (sender_id, client_id);
alter table public.messages add constraint messages_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE;
alter table public.messages add constraint messages_hidden_by_fkey FOREIGN KEY (hidden_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.messages add constraint messages_kind_known CHECK ((kind = ANY (ARRAY['text'::text, 'phone_share'::text, 'system'::text, 'media'::text, 'book'::text])));
alter table public.messages add constraint messages_media_shape CHECK ((((kind = 'media'::text) = (media_kind IS NOT NULL)) AND ((media_kind IS NULL) OR (media_kind = ANY (ARRAY['image'::text, 'gif'::text, 'voice'::text]))) AND ((kind <> 'media'::text) OR (media_path IS NOT NULL) OR (media_url IS NOT NULL) OR (sender_id IS NULL)) AND ((media_path IS NULL) OR (media_url IS NULL)) AND ((media_url IS NULL) OR ((media_kind = 'gif'::text) AND (char_length(media_url) <= 500) AND (media_url ~ '^https://static[0-9]*\.klipy\.com/[A-Za-z0-9._~%/+=?&-]+$'::text))) AND ((kind <> 'media'::text) OR (media_kind = 'voice'::text) OR (((media_width >= 1) AND (media_width <= 10000)) AND ((media_height >= 1) AND (media_height <= 10000)))) AND ((media_kind IS DISTINCT FROM 'voice'::text) OR ((media_width IS NULL) AND (media_height IS NULL) AND (media_url IS NULL) AND ((media_duration_ms >= 1) AND (media_duration_ms <= 120000)))) AND ((media_kind = 'voice'::text) OR ((media_duration_ms IS NULL) AND (media_peaks IS NULL))) AND ((media_peaks IS NULL) OR (((cardinality(media_peaks) >= 1) AND (cardinality(media_peaks) <= 48)) AND (0 <= ALL (media_peaks)) AND (100 >= ALL (media_peaks)))) AND ((kind = 'media'::text) OR ((media_path IS NULL) AND (media_url IS NULL) AND (media_width IS NULL) AND (media_height IS NULL))) AND ((kind <> 'media'::text) OR (char_length(body) <= 2000))));
alter table public.messages add constraint messages_phone_e164 CHECK (((kind <> 'phone_share'::text) OR (body ~ '^\+[1-9][0-9]{6,14}$'::text) OR ((sender_id IS NULL) AND (body = ''::text))));
alter table public.messages add constraint messages_pkey PRIMARY KEY (id);
alter table public.messages add constraint messages_reply_not_itself CHECK (((reply_to IS NULL) OR (reply_to <> id)));
alter table public.messages add constraint messages_reply_to_fkey FOREIGN KEY (reply_to) REFERENCES messages(id) ON DELETE SET NULL;
alter table public.messages add constraint messages_sender_id_fkey FOREIGN KEY (sender_id) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.messages add constraint messages_spoiler_chapter CHECK (((NOT spoiler) OR (chapter_id IS NOT NULL)));
alter table public.messages add constraint messages_subject_id_fkey FOREIGN KEY (subject_id) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.messages add constraint messages_system_key CHECK (((kind <> 'system'::text) OR ((body = ANY (ARRAY['connected'::text, 'host_opened'::text, 'group_created'::text, 'call_group_created'::text, 'group_added'::text, 'group_joined'::text, 'group_left'::text, 'group_removed'::text, 'group_renamed'::text, 'group_photo'::text, 'group_admin'::text, 'group_admin_removed'::text, 'call_gone'::text, 'call_chat_closed'::text, 'call_chat_opened'::text, 'buddy_read_started'::text])) AND (sender_id IS NULL))));
alter table public.messages add constraint messages_system_people CHECK (((kind = 'system'::text) OR ((actor_id IS NULL) AND (subject_id IS NULL))));
alter table public.messages add constraint messages_text_length CHECK (((kind <> 'text'::text) OR ((char_length(body) >= 1) AND (char_length(body) <= 2000))));

-- indexes
CREATE INDEX messages_actor_idx ON public.messages USING btree (actor_id) WHERE (actor_id IS NOT NULL);
CREATE INDEX messages_buddy_read_idx ON public.messages USING btree (buddy_read_id) WHERE (buddy_read_id IS NOT NULL);
CREATE INDEX messages_chapter_idx ON public.messages USING btree (chapter_id, created_at DESC) WHERE (chapter_id IS NOT NULL);
CREATE INDEX messages_chat_idx ON public.messages USING btree (conversation_id, created_at DESC, id DESC) WHERE (chapter_id IS NULL);
CREATE INDEX messages_conversation_idx ON public.messages USING btree (conversation_id, created_at DESC);
CREATE UNIQUE INDEX messages_media_path_idx ON public.messages USING btree (media_path) WHERE (media_path IS NOT NULL);
CREATE INDEX messages_reply_to_idx ON public.messages USING btree (reply_to);
CREATE INDEX messages_sender_idx ON public.messages USING btree (sender_id, created_at DESC);
CREATE INDEX messages_subject_idx ON public.messages USING btree (subject_id) WHERE (subject_id IS NOT NULL);

-- row level security
alter table public.messages enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.messages to service_role;
grant insert on table public.messages to service_role;
grant maintain on table public.messages to service_role;
grant references on table public.messages to service_role;
grant select on table public.messages to authenticated;
grant select on table public.messages to service_role;
grant trigger on table public.messages to service_role;
grant truncate on table public.messages to service_role;
grant update on table public.messages to service_role;
