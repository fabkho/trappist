create table public.feed_poll_votes (
  option_id uuid not null,
  post_id uuid not null,
  voter_id uuid not null,
  created_at timestamp with time zone default now() not null
);

-- constraints
alter table public.feed_poll_votes add constraint feed_poll_votes_option FOREIGN KEY (option_id, post_id) REFERENCES feed_poll_options(id, post_id) ON DELETE CASCADE;
alter table public.feed_poll_votes add constraint feed_poll_votes_pkey PRIMARY KEY (option_id, voter_id);
alter table public.feed_poll_votes add constraint feed_poll_votes_voter_id_fkey FOREIGN KEY (voter_id) REFERENCES accounts(id) ON DELETE CASCADE;

-- indexes
CREATE INDEX feed_poll_votes_voter_id_idx ON public.feed_poll_votes USING btree (voter_id);
CREATE INDEX feed_poll_votes_voter_idx ON public.feed_poll_votes USING btree (post_id, voter_id);

-- row level security
alter table public.feed_poll_votes enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.feed_poll_votes to service_role;
grant insert on table public.feed_poll_votes to service_role;
grant maintain on table public.feed_poll_votes to service_role;
grant references on table public.feed_poll_votes to service_role;
grant select on table public.feed_poll_votes to service_role;
grant trigger on table public.feed_poll_votes to service_role;
grant truncate on table public.feed_poll_votes to service_role;
grant update on table public.feed_poll_votes to service_role;
