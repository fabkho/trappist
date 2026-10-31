create table public.message_reactions (
  message_id uuid not null,
  account_id uuid not null,
  emoji text not null,
  created_at timestamp with time zone default now() not null
);

-- constraints
alter table public.message_reactions add constraint message_reactions_account_id_fkey FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE;
alter table public.message_reactions add constraint message_reactions_emoji_known CHECK ((emoji = ANY (ARRAY['❤️'::text, '😂'::text, '😮'::text, '😢'::text, '🔥'::text, '📚'::text])));
alter table public.message_reactions add constraint message_reactions_message_id_fkey FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE CASCADE;
alter table public.message_reactions add constraint message_reactions_pkey PRIMARY KEY (message_id, account_id);

-- indexes
CREATE INDEX message_reactions_account_idx ON public.message_reactions USING btree (account_id);

-- row level security
alter table public.message_reactions enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.message_reactions to authenticated;
grant delete on table public.message_reactions to service_role;
grant insert (account_id) on table public.message_reactions to authenticated;
grant insert (emoji) on table public.message_reactions to authenticated;
grant insert (message_id) on table public.message_reactions to authenticated;
grant insert on table public.message_reactions to service_role;
grant maintain on table public.message_reactions to service_role;
grant references on table public.message_reactions to service_role;
grant select on table public.message_reactions to authenticated;
grant select on table public.message_reactions to service_role;
grant trigger on table public.message_reactions to service_role;
grant truncate on table public.message_reactions to service_role;
grant update (account_id) on table public.message_reactions to authenticated;
grant update (emoji) on table public.message_reactions to authenticated;
grant update (message_id) on table public.message_reactions to authenticated;
grant update on table public.message_reactions to service_role;
