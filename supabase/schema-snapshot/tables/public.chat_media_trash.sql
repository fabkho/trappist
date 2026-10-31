create table public.chat_media_trash (
  path text not null,
  queued_at timestamp with time zone default now() not null,
  bucket text default 'chat-media'::text not null
);

-- constraints
alter table public.chat_media_trash add constraint chat_media_trash_bucket CHECK ((bucket = ANY (ARRAY['chat-media'::text, 'feed-media'::text, 'chat-group-photos'::text])));
alter table public.chat_media_trash add constraint chat_media_trash_pkey PRIMARY KEY (path);

-- row level security
alter table public.chat_media_trash enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.chat_media_trash to service_role;
grant insert on table public.chat_media_trash to service_role;
grant maintain on table public.chat_media_trash to service_role;
grant references on table public.chat_media_trash to service_role;
grant select on table public.chat_media_trash to service_role;
grant trigger on table public.chat_media_trash to service_role;
grant truncate on table public.chat_media_trash to service_role;
grant update on table public.chat_media_trash to service_role;
