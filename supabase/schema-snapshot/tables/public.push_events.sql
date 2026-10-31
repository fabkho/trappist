create table public.push_events (
  id uuid default gen_random_uuid() not null,
  recipient uuid not null,
  kind text not null,
  actor uuid,
  conversation_id uuid,
  created_at timestamp with time zone default now() not null,
  sent_at timestamp with time zone,
  error text,
  media text,
  post_id uuid,
  comment_id uuid,
  message_id uuid
);

-- constraints
alter table public.push_events add constraint push_events_actor_fkey FOREIGN KEY (actor) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.push_events add constraint push_events_comment_id_fkey FOREIGN KEY (comment_id) REFERENCES feed_comments(id) ON DELETE CASCADE;
alter table public.push_events add constraint push_events_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE;
alter table public.push_events add constraint push_events_kind CHECK ((kind = ANY (ARRAY['message'::text, 'request'::text, 'accept'::text, 'feed_comment'::text, 'feed_reply'::text, 'feed_reaction'::text, 'feed_poll_ended'::text, 'feed_pinned'::text, 'feed_friend_post'::text, 'orga_mail_cap'::text, 'orga_mail_fallback'::text, 'orga_mail_failed'::text, 'group_message'::text, 'group_added'::text, 'group_invite'::text, 'chapter_reply'::text, 'birthday'::text])));
alter table public.push_events add constraint push_events_media CHECK (((media IS NULL) OR (media = ANY (ARRAY['image'::text, 'gif'::text, 'voice'::text, 'book_reading'::text, 'book_finished'::text, 'book_quote'::text]))));
alter table public.push_events add constraint push_events_message_id_fkey FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE SET NULL;
alter table public.push_events add constraint push_events_pkey PRIMARY KEY (id);
alter table public.push_events add constraint push_events_post_id_fkey FOREIGN KEY (post_id) REFERENCES feed_posts(id) ON DELETE CASCADE;
alter table public.push_events add constraint push_events_recipient_fkey FOREIGN KEY (recipient) REFERENCES profiles(id) ON DELETE CASCADE;

-- indexes
CREATE INDEX push_events_actor_idx ON public.push_events USING btree (actor);
CREATE UNIQUE INDEX push_events_birthday_day_idx ON public.push_events USING btree (recipient, (((created_at AT TIME ZONE 'Europe/Berlin'::text))::date)) WHERE (kind = 'birthday'::text);
CREATE INDEX push_events_comment_idx ON public.push_events USING btree (comment_id);
CREATE INDEX push_events_conversation_idx ON public.push_events USING btree (conversation_id);
CREATE INDEX push_events_created_idx ON public.push_events USING btree (created_at);
CREATE INDEX push_events_message_idx ON public.push_events USING btree (message_id) WHERE (message_id IS NOT NULL);
CREATE INDEX push_events_post_idx ON public.push_events USING btree (post_id, kind, recipient) WHERE (post_id IS NOT NULL);
CREATE INDEX push_events_recipient_idx ON public.push_events USING btree (recipient);
CREATE INDEX push_events_unsent_idx ON public.push_events USING btree (created_at) WHERE ((sent_at IS NULL) AND (error IS NULL));

-- row level security
alter table public.push_events enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.push_events to service_role;
grant insert on table public.push_events to service_role;
grant maintain on table public.push_events to service_role;
grant references on table public.push_events to service_role;
grant select on table public.push_events to service_role;
grant trigger on table public.push_events to service_role;
grant truncate on table public.push_events to service_role;
grant update on table public.push_events to service_role;
