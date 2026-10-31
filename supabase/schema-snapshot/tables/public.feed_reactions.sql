create table public.feed_reactions (
  post_id uuid not null,
  account_id uuid not null,
  emoji text not null,
  created_at timestamp with time zone default now() not null
);

-- constraints
alter table public.feed_reactions add constraint feed_reactions_account_id_fkey FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE;
alter table public.feed_reactions add constraint feed_reactions_emoji_known CHECK ((emoji = ANY (reaction_emojis())));
alter table public.feed_reactions add constraint feed_reactions_pkey PRIMARY KEY (post_id, account_id);
alter table public.feed_reactions add constraint feed_reactions_post_id_fkey FOREIGN KEY (post_id) REFERENCES feed_posts(id) ON DELETE CASCADE;

-- indexes
CREATE INDEX feed_reactions_account_idx ON public.feed_reactions USING btree (account_id);

-- row level security
alter table public.feed_reactions enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.feed_reactions to authenticated;
grant delete on table public.feed_reactions to service_role;
grant insert (account_id) on table public.feed_reactions to authenticated;
grant insert (emoji) on table public.feed_reactions to authenticated;
grant insert (post_id) on table public.feed_reactions to authenticated;
grant insert on table public.feed_reactions to service_role;
grant maintain on table public.feed_reactions to service_role;
grant references on table public.feed_reactions to service_role;
grant select on table public.feed_reactions to authenticated;
grant select on table public.feed_reactions to service_role;
grant trigger on table public.feed_reactions to service_role;
grant truncate on table public.feed_reactions to service_role;
grant update (account_id) on table public.feed_reactions to authenticated;
grant update (emoji) on table public.feed_reactions to authenticated;
grant update (post_id) on table public.feed_reactions to authenticated;
grant update on table public.feed_reactions to service_role;
