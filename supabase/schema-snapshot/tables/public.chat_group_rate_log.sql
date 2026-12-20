create table public.chat_group_rate_log (
  id bigint generated always as identity not null,
  actor_id uuid not null,
  kind text not null,
  n integer not null,
  created_at timestamp with time zone default now() not null
);

-- constraints
alter table public.chat_group_rate_log add constraint chat_group_rate_log_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.chat_group_rate_log add constraint chat_group_rate_log_kind CHECK ((kind = ANY (ARRAY['group'::text, 'add'::text, 'community'::text, 'join'::text])));
alter table public.chat_group_rate_log add constraint chat_group_rate_log_n CHECK ((n >= 1));
alter table public.chat_group_rate_log add constraint chat_group_rate_log_pkey PRIMARY KEY (id);

-- indexes
CREATE INDEX chat_group_rate_log_actor_idx ON public.chat_group_rate_log USING btree (actor_id, created_at);

-- row level security
alter table public.chat_group_rate_log enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.chat_group_rate_log to service_role;
grant insert on table public.chat_group_rate_log to service_role;
grant maintain on table public.chat_group_rate_log to service_role;
grant references on table public.chat_group_rate_log to service_role;
grant select on table public.chat_group_rate_log to service_role;
grant trigger on table public.chat_group_rate_log to service_role;
grant truncate on table public.chat_group_rate_log to service_role;
grant update on table public.chat_group_rate_log to service_role;
