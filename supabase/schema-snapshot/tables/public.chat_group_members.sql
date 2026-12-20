create table public.chat_group_members (
  conversation_id uuid not null,
  member_id uuid not null,
  role text default 'member'::text not null,
  added_by uuid,
  joined_at timestamp with time zone default clock_timestamp() not null,
  left_at timestamp with time zone,
  left_reason text,
  last_read_at timestamp with time zone,
  muted_until timestamp with time zone,
  notify boolean default true not null
);

-- constraints
alter table public.chat_group_members add constraint chat_group_members_added_by_fkey FOREIGN KEY (added_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.chat_group_members add constraint chat_group_members_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES chat_groups(conversation_id) ON DELETE CASCADE;
alter table public.chat_group_members add constraint chat_group_members_left CHECK (((left_at IS NULL) = (left_reason IS NULL)));
alter table public.chat_group_members add constraint chat_group_members_left_reason CHECK ((left_reason = ANY (ARRAY['left'::text, 'removed'::text])));
alter table public.chat_group_members add constraint chat_group_members_member_id_fkey FOREIGN KEY (member_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.chat_group_members add constraint chat_group_members_pkey PRIMARY KEY (conversation_id, member_id);
alter table public.chat_group_members add constraint chat_group_members_role CHECK ((role = ANY (ARRAY['admin'::text, 'member'::text])));

-- indexes
CREATE INDEX chat_group_members_active_idx ON public.chat_group_members USING btree (member_id) WHERE (left_at IS NULL);
CREATE INDEX chat_group_members_added_by_idx ON public.chat_group_members USING btree (added_by);
CREATE INDEX chat_group_members_member_idx ON public.chat_group_members USING btree (member_id);

-- row level security
alter table public.chat_group_members enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.chat_group_members to service_role;
grant insert on table public.chat_group_members to service_role;
grant maintain on table public.chat_group_members to service_role;
grant references on table public.chat_group_members to service_role;
grant select on table public.chat_group_members to service_role;
grant trigger on table public.chat_group_members to service_role;
grant truncate on table public.chat_group_members to service_role;
grant update on table public.chat_group_members to service_role;
