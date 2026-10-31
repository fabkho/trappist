create table public.invite_redemptions (
  invite_code_id uuid not null,
  account_id uuid not null,
  weekend_id uuid,
  redeemed_at timestamp with time zone default now() not null
);

-- constraints
alter table public.invite_redemptions add constraint invite_redemptions_account_id_fkey FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE;
alter table public.invite_redemptions add constraint invite_redemptions_invite_code_id_fkey FOREIGN KEY (invite_code_id) REFERENCES invite_codes(id) ON DELETE CASCADE;
alter table public.invite_redemptions add constraint invite_redemptions_pkey PRIMARY KEY (invite_code_id, account_id);
alter table public.invite_redemptions add constraint invite_redemptions_weekend_id_fkey FOREIGN KEY (weekend_id) REFERENCES weekends(id) ON DELETE SET NULL;

-- indexes
CREATE INDEX invite_redemptions_account_idx ON public.invite_redemptions USING btree (account_id);

-- row level security
alter table public.invite_redemptions enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.invite_redemptions to service_role;
grant insert on table public.invite_redemptions to service_role;
grant maintain on table public.invite_redemptions to service_role;
grant references on table public.invite_redemptions to service_role;
grant select on table public.invite_redemptions to service_role;
grant trigger on table public.invite_redemptions to service_role;
grant truncate on table public.invite_redemptions to service_role;
grant update on table public.invite_redemptions to service_role;
