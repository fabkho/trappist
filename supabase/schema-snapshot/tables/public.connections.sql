create table public.connections (
  id uuid default gen_random_uuid() not null,
  requester_id uuid not null,
  addressee_id uuid not null,
  status text default 'pending'::text not null,
  created_at timestamp with time zone default now() not null,
  responded_at timestamp with time zone,
  withdrawn_at timestamp with time zone
);

-- constraints
alter table public.connections add constraint connections_addressee_id_fkey FOREIGN KEY (addressee_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.connections add constraint connections_not_self CHECK ((requester_id <> addressee_id));
alter table public.connections add constraint connections_pkey PRIMARY KEY (id);
alter table public.connections add constraint connections_requester_id_fkey FOREIGN KEY (requester_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.connections add constraint connections_responded CHECK (((status = 'pending'::text) = (responded_at IS NULL)));
alter table public.connections add constraint connections_status_known CHECK ((status = ANY (ARRAY['pending'::text, 'accepted'::text, 'declined'::text])));
alter table public.connections add constraint connections_withdrawn_declined CHECK (((withdrawn_at IS NULL) OR (status = 'declined'::text)));

-- indexes
CREATE INDEX connections_addressee_idx ON public.connections USING btree (addressee_id);
CREATE UNIQUE INDEX connections_pair_idx ON public.connections USING btree (LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id));
CREATE INDEX connections_requester_idx ON public.connections USING btree (requester_id);

-- row level security
alter table public.connections enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.connections to service_role;
grant insert on table public.connections to service_role;
grant maintain on table public.connections to service_role;
grant references on table public.connections to service_role;
grant select (addressee_id) on table public.connections to authenticated;
grant select (created_at) on table public.connections to authenticated;
grant select (id) on table public.connections to authenticated;
grant select (requester_id) on table public.connections to authenticated;
grant select on table public.connections to service_role;
grant trigger on table public.connections to service_role;
grant truncate on table public.connections to service_role;
grant update on table public.connections to service_role;
