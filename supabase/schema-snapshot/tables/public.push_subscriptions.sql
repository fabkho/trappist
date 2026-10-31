create table public.push_subscriptions (
  id uuid default gen_random_uuid() not null,
  profile_id uuid not null,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamp with time zone default now() not null,
  last_used_at timestamp with time zone default now() not null
);

-- constraints
alter table public.push_subscriptions add constraint push_subscriptions_auth_b64 CHECK ((auth ~ '^[A-Za-z0-9_=-]{16,64}$'::text));
alter table public.push_subscriptions add constraint push_subscriptions_endpoint_key UNIQUE (endpoint);
alter table public.push_subscriptions add constraint push_subscriptions_endpoint_url CHECK (((endpoint ~ '^https?://[^[:space:]]+$'::text) AND (char_length(endpoint) <= 2000)));
alter table public.push_subscriptions add constraint push_subscriptions_p256dh_b64 CHECK ((p256dh ~ '^[A-Za-z0-9_=-]{40,200}$'::text));
alter table public.push_subscriptions add constraint push_subscriptions_pkey PRIMARY KEY (id);
alter table public.push_subscriptions add constraint push_subscriptions_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.push_subscriptions add constraint push_subscriptions_user_agent_len CHECK ((char_length(user_agent) <= 500));

-- indexes
CREATE INDEX push_subscriptions_profile_idx ON public.push_subscriptions USING btree (profile_id);

-- row level security
alter table public.push_subscriptions enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.push_subscriptions to service_role;
grant insert on table public.push_subscriptions to service_role;
grant maintain on table public.push_subscriptions to service_role;
grant references on table public.push_subscriptions to service_role;
grant select on table public.push_subscriptions to service_role;
grant trigger on table public.push_subscriptions to service_role;
grant truncate on table public.push_subscriptions to service_role;
grant update on table public.push_subscriptions to service_role;
