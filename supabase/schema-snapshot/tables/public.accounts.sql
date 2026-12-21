create table public.accounts (
  id uuid not null,
  role user_role default 'member'::user_role not null,
  invite_code_id uuid,
  terms_accepted_at timestamp with time zone not null,
  created_at timestamp with time zone default now() not null,
  is_host boolean default false not null,
  banned_at timestamp with time zone,
  banned_by uuid,
  ban_reason text,
  hidden boolean default false not null,
  in_suggestions boolean default true not null
);

-- constraints
alter table public.accounts add constraint accounts_ban_reason_len CHECK (((ban_reason IS NULL) OR ((banned_at IS NOT NULL) AND ((char_length(ban_reason) >= 1) AND (char_length(ban_reason) <= 500)))));
alter table public.accounts add constraint accounts_banned_by_fkey FOREIGN KEY (banned_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.accounts add constraint accounts_banned_by_with_ban CHECK (((banned_by IS NULL) OR (banned_at IS NOT NULL)));
alter table public.accounts add constraint accounts_hidden_is_admin CHECK (((NOT hidden) OR (role = 'admin'::user_role)));
alter table public.accounts add constraint accounts_host_is_admin CHECK (((NOT is_host) OR (role = 'admin'::user_role)));
alter table public.accounts add constraint accounts_host_not_banned CHECK ((NOT (is_host AND (banned_at IS NOT NULL))));
alter table public.accounts add constraint accounts_host_not_hidden CHECK ((NOT (hidden AND is_host)));
alter table public.accounts add constraint accounts_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.accounts add constraint accounts_invite_code_id_fkey FOREIGN KEY (invite_code_id) REFERENCES invite_codes(id) ON DELETE SET NULL;
alter table public.accounts add constraint accounts_pkey PRIMARY KEY (id);

-- indexes
CREATE UNIQUE INDEX accounts_one_host ON public.accounts USING btree (is_host) WHERE is_host;

-- row level security
alter table public.accounts enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.accounts to service_role;
grant insert on table public.accounts to service_role;
grant maintain on table public.accounts to service_role;
grant references on table public.accounts to service_role;
grant select on table public.accounts to authenticated;
grant select on table public.accounts to service_role;
grant trigger on table public.accounts to service_role;
grant truncate on table public.accounts to service_role;
grant update (role) on table public.accounts to authenticated;
grant update on table public.accounts to service_role;
