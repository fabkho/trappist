create table public.book_aliases (
  alias_key text not null,
  canonical_key text not null
);

-- constraints
alter table public.book_aliases add constraint book_aliases_alias_key_check CHECK (((alias_key <> ''::text) AND (alias_key = matching_fold(alias_key))));
alter table public.book_aliases add constraint book_aliases_canonical_key_check CHECK (((canonical_key <> ''::text) AND (canonical_key = matching_fold(canonical_key))));
alter table public.book_aliases add constraint book_aliases_check CHECK ((alias_key <> canonical_key));
alter table public.book_aliases add constraint book_aliases_pkey PRIMARY KEY (alias_key);

-- row level security
alter table public.book_aliases enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.book_aliases to service_role;
grant insert on table public.book_aliases to service_role;
grant maintain on table public.book_aliases to service_role;
grant references on table public.book_aliases to service_role;
grant select on table public.book_aliases to service_role;
grant trigger on table public.book_aliases to service_role;
grant truncate on table public.book_aliases to service_role;
grant update on table public.book_aliases to service_role;
