create table public.conversations (
  id uuid default gen_random_uuid() not null,
  connection_id uuid,
  created_at timestamp with time zone default now() not null,
  last_message_at timestamp with time zone default now() not null,
  member_a uuid,
  member_b uuid,
  kind text default 'connection'::text not null
);

-- constraints
alter table public.conversations add constraint conversations_connection_id_fkey FOREIGN KEY (connection_id) REFERENCES connections(id) ON UPDATE CASCADE ON DELETE SET NULL;
alter table public.conversations add constraint conversations_connection_id_key UNIQUE (connection_id);
alter table public.conversations add constraint conversations_group_shape CHECK (((kind <> 'group'::text) OR ((member_a IS NULL) AND (member_b IS NULL) AND (connection_id IS NULL))));
alter table public.conversations add constraint conversations_kind_known CHECK ((kind = ANY (ARRAY['connection'::text, 'host'::text, 'group'::text])));
alter table public.conversations add constraint conversations_member_a_fkey FOREIGN KEY (member_a) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.conversations add constraint conversations_member_b_fkey FOREIGN KEY (member_b) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.conversations add constraint conversations_pkey PRIMARY KEY (id);

-- indexes
CREATE UNIQUE INDEX conversations_host_pair_idx ON public.conversations USING btree (member_a, member_b) WHERE (kind = 'host'::text);
CREATE INDEX conversations_last_message_idx ON public.conversations USING btree (last_message_at DESC);
CREATE INDEX conversations_member_a_idx ON public.conversations USING btree (member_a);
CREATE INDEX conversations_member_b_idx ON public.conversations USING btree (member_b);

-- row level security
alter table public.conversations enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.conversations to service_role;
grant insert on table public.conversations to service_role;
grant maintain on table public.conversations to service_role;
grant references on table public.conversations to service_role;
grant select on table public.conversations to authenticated;
grant select on table public.conversations to service_role;
grant trigger on table public.conversations to service_role;
grant truncate on table public.conversations to service_role;
grant update on table public.conversations to service_role;
