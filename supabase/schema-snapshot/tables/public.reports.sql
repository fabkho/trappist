create table public.reports (
  id uuid default gen_random_uuid() not null,
  reporter_id uuid,
  reported_id uuid not null,
  reason text not null,
  note text,
  conversation_id uuid,
  created_at timestamp with time zone default now() not null,
  resolved_at timestamp with time zone,
  resolved_by uuid,
  post_id uuid,
  excerpt text,
  comment_id uuid,
  item_kind text,
  message_id uuid
);

-- constraints
alter table public.reports add constraint reports_comment_id_fkey FOREIGN KEY (comment_id) REFERENCES feed_comments(id) ON DELETE SET NULL;
alter table public.reports add constraint reports_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE SET NULL;
alter table public.reports add constraint reports_excerpt_len CHECK (((excerpt IS NULL) OR ((char_length(excerpt) >= 1) AND (char_length(excerpt) <= 2000))));
alter table public.reports add constraint reports_item_kind_known CHECK (((item_kind IS NULL) OR (item_kind = ANY (ARRAY['post'::text, 'comment'::text, 'message'::text]))));
alter table public.reports add constraint reports_message_id_fkey FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE SET NULL;
alter table public.reports add constraint reports_not_self CHECK ((reporter_id IS DISTINCT FROM reported_id));
alter table public.reports add constraint reports_note_len CHECK (((note IS NULL) OR ((char_length(note) >= 1) AND (char_length(note) <= 1000))));
alter table public.reports add constraint reports_one_target CHECK (((num_nonnulls(post_id, comment_id, message_id) <= 1) AND ((conversation_id IS NULL) OR ((post_id IS NULL) AND (comment_id IS NULL)))));
alter table public.reports add constraint reports_pkey PRIMARY KEY (id);
alter table public.reports add constraint reports_post_id_fkey FOREIGN KEY (post_id) REFERENCES feed_posts(id) ON DELETE SET NULL;
alter table public.reports add constraint reports_reason_known CHECK ((reason = ANY (ARRAY['belaestigung'::text, 'spam'::text, 'unangemessen'::text, 'fake'::text, 'sonstiges'::text])));
alter table public.reports add constraint reports_reported_id_fkey FOREIGN KEY (reported_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.reports add constraint reports_reporter_id_fkey FOREIGN KEY (reporter_id) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.reports add constraint reports_resolved_by_fkey FOREIGN KEY (resolved_by) REFERENCES auth.users(id) ON DELETE SET NULL;

-- indexes
CREATE INDEX reports_comment_idx ON public.reports USING btree (comment_id);
CREATE INDEX reports_conversation_idx ON public.reports USING btree (conversation_id);
CREATE INDEX reports_open_idx ON public.reports USING btree (created_at DESC) WHERE (resolved_at IS NULL);
CREATE INDEX reports_post_idx ON public.reports USING btree (post_id);
CREATE INDEX reports_reported_idx ON public.reports USING btree (reported_id);
CREATE INDEX reports_reporter_idx ON public.reports USING btree (reporter_id, created_at DESC);
CREATE INDEX reports_resolved_by_idx ON public.reports USING btree (resolved_by);

-- row level security
alter table public.reports enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.reports to service_role;
grant insert on table public.reports to service_role;
grant maintain on table public.reports to service_role;
grant references on table public.reports to service_role;
grant select on table public.reports to authenticated;
grant select on table public.reports to service_role;
grant trigger on table public.reports to service_role;
grant truncate on table public.reports to service_role;
grant update on table public.reports to service_role;
