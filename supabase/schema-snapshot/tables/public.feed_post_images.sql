create table public.feed_post_images (
  post_id uuid not null,
  "position" smallint not null,
  path text not null,
  width integer not null,
  height integer not null,
  media_kind text not null
);

-- constraints
alter table public.feed_post_images add constraint feed_post_images_kind CHECK ((media_kind = ANY (ARRAY['image'::text, 'gif'::text])));
alter table public.feed_post_images add constraint feed_post_images_path_unique UNIQUE (path);
alter table public.feed_post_images add constraint feed_post_images_pkey PRIMARY KEY (post_id, "position");
alter table public.feed_post_images add constraint feed_post_images_position CHECK ((("position" >= 0) AND ("position" <= 3)));
alter table public.feed_post_images add constraint feed_post_images_post_id_fkey FOREIGN KEY (post_id) REFERENCES feed_posts(id) ON DELETE CASCADE;
alter table public.feed_post_images add constraint feed_post_images_size CHECK ((((width >= 1) AND (width <= 10000)) AND ((height >= 1) AND (height <= 10000))));

-- row level security
alter table public.feed_post_images enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.feed_post_images to service_role;
grant insert on table public.feed_post_images to service_role;
grant maintain on table public.feed_post_images to service_role;
grant references on table public.feed_post_images to service_role;
grant select on table public.feed_post_images to service_role;
grant trigger on table public.feed_post_images to service_role;
grant truncate on table public.feed_post_images to service_role;
grant update on table public.feed_post_images to service_role;
