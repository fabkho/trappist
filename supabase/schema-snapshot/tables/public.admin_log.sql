create table public.admin_log (
  id bigint generated always as identity not null,
  at timestamp with time zone default clock_timestamp() not null,
  actor_id uuid,
  actor_label text,
  action text not null,
  target_id uuid,
  target_label text,
  detail jsonb default '{}'::jsonb not null
);

-- constraints
alter table public.admin_log add constraint admin_log_action_known CHECK ((action = ANY (ARRAY['weekend_created'::text, 'weekend_updated'::text, 'weekend_retired'::text, 'weekend_restored'::text, 'weekend_deleted'::text, 'invite_created'::text, 'invite_revoked'::text, 'member_banned'::text, 'member_unbanned'::text, 'report_resolved'::text, 'profile_hidden'::text, 'profile_shown'::text, 'member_weekend_added'::text, 'member_weekend_removed'::text, 'option_added'::text, 'option_renamed'::text, 'options_reordered'::text, 'option_retired'::text, 'option_restored'::text, 'post_pinned'::text, 'post_unpinned'::text, 'post_hidden'::text, 'post_unhidden'::text, 'post_deleted'::text, 'comment_hidden'::text, 'comment_unhidden'::text, 'comment_deleted'::text, 'mail_fallback'::text, 'mail_failed'::text, 'message_hidden'::text, 'message_unhidden'::text])));
alter table public.admin_log add constraint admin_log_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.admin_log add constraint admin_log_pkey PRIMARY KEY (id);

-- indexes
CREATE INDEX admin_log_at_idx ON public.admin_log USING btree (at DESC, id DESC);

-- row level security
alter table public.admin_log enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.admin_log to service_role;
grant insert on table public.admin_log to service_role;
grant maintain on table public.admin_log to service_role;
grant references on table public.admin_log to service_role;
grant select on table public.admin_log to service_role;
grant trigger on table public.admin_log to service_role;
grant truncate on table public.admin_log to service_role;
grant update on table public.admin_log to service_role;
