create table public.notification_prefs (
  profile_id uuid not null,
  requests boolean default true not null,
  messages boolean default true not null,
  accepts boolean default true not null,
  updated_at timestamp with time zone default now() not null,
  feed_comments boolean default true not null,
  feed_replies boolean default true not null,
  feed_reactions boolean default false not null,
  feed_poll_ended boolean default true not null,
  feed_pinned boolean default true not null,
  feed_friend_posts boolean default false not null,
  orga_mail boolean default true not null,
  groups boolean default true not null,
  buddy_replies boolean default true not null,
  birthdays boolean default true not null
);

-- constraints
alter table public.notification_prefs add constraint notification_prefs_pkey PRIMARY KEY (profile_id);
alter table public.notification_prefs add constraint notification_prefs_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE;

-- row level security
alter table public.notification_prefs enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.notification_prefs to service_role;
grant insert on table public.notification_prefs to service_role;
grant maintain on table public.notification_prefs to service_role;
grant references on table public.notification_prefs to service_role;
grant select on table public.notification_prefs to service_role;
grant trigger on table public.notification_prefs to service_role;
grant truncate on table public.notification_prefs to service_role;
grant update on table public.notification_prefs to service_role;
