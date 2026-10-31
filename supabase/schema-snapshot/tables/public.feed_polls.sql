create table public.feed_polls (
  post_id uuid not null,
  question text not null,
  multi boolean default false not null,
  ends_at timestamp with time zone,
  closed_at timestamp with time zone,
  ended_pushed_at timestamp with time zone
);

-- constraints
alter table public.feed_polls add constraint feed_polls_pkey PRIMARY KEY (post_id);
alter table public.feed_polls add constraint feed_polls_post_id_fkey FOREIGN KEY (post_id) REFERENCES feed_posts(id) ON DELETE CASCADE;
alter table public.feed_polls add constraint feed_polls_question_len CHECK (((char_length(question) >= 1) AND (char_length(question) <= 300)));

-- row level security
alter table public.feed_polls enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.feed_polls to service_role;
grant insert on table public.feed_polls to service_role;
grant maintain on table public.feed_polls to service_role;
grant references on table public.feed_polls to service_role;
grant select on table public.feed_polls to service_role;
grant trigger on table public.feed_polls to service_role;
grant truncate on table public.feed_polls to service_role;
grant update on table public.feed_polls to service_role;
