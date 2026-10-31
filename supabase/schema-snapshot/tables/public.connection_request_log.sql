create table public.connection_request_log (
  requester_id uuid not null,
  requested_at timestamp with time zone default now() not null
);

-- constraints
alter table public.connection_request_log add constraint connection_request_log_requester_id_fkey FOREIGN KEY (requester_id) REFERENCES profiles(id) ON DELETE CASCADE;

-- indexes
CREATE INDEX connection_request_log_idx ON public.connection_request_log USING btree (requester_id, requested_at);

-- row level security
alter table public.connection_request_log enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.connection_request_log to service_role;
grant insert on table public.connection_request_log to service_role;
grant maintain on table public.connection_request_log to service_role;
grant references on table public.connection_request_log to service_role;
grant select on table public.connection_request_log to service_role;
grant trigger on table public.connection_request_log to service_role;
grant truncate on table public.connection_request_log to service_role;
grant update on table public.connection_request_log to service_role;
