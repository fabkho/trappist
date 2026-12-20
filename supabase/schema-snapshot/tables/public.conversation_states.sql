create table public.conversation_states (
  member_id uuid not null,
  conversation_id uuid not null,
  pinned_at timestamp with time zone,
  hidden_at timestamp with time zone
);

-- constraints
alter table public.conversation_states add constraint conversation_states_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE;
alter table public.conversation_states add constraint conversation_states_member_id_fkey FOREIGN KEY (member_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.conversation_states add constraint conversation_states_not_empty CHECK (((pinned_at IS NOT NULL) OR (hidden_at IS NOT NULL)));
alter table public.conversation_states add constraint conversation_states_pkey PRIMARY KEY (member_id, conversation_id);

-- indexes
CREATE INDEX conversation_states_conversation_idx ON public.conversation_states USING btree (conversation_id);

-- row level security
alter table public.conversation_states enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.conversation_states to service_role;
grant insert on table public.conversation_states to service_role;
grant maintain on table public.conversation_states to service_role;
grant references on table public.conversation_states to service_role;
grant select on table public.conversation_states to service_role;
grant trigger on table public.conversation_states to service_role;
grant truncate on table public.conversation_states to service_role;
grant update on table public.conversation_states to service_role;
