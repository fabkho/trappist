-- Chat pictures do not outlive their messages (privacy, before go-live).
--
-- The bucket chat-media (20270112120000_chat_media.sql) holds a member's photos
-- and the GIFs copied for her. An object could stay in storage after its
-- message was gone:
--
--   1. a conversation ends: profiles_before_delete removes a blocked or
--      departed conversation when a member deletes her account, and the
--      messages go with it by cascade (as does a deleted connection);
--   2. a member deletes her account: her messages stay, but media_path is
--      cleared (the data layer removes her objects first; had that failed, or
--      the user been deleted outside the app, the object would stay);
--   3. an upload never got a message (a photo picked, the chat closed; a GIF
--      stored, the send failed).
--
-- (Members cannot delete a single message; a ban hides and locks but removes
-- nothing, by design reversible.)
--
-- The database cannot remove the file itself: storage.objects refuses a direct
-- delete (protect_objects_delete), and deleting the row would leave the bytes
-- behind. Files go through the Storage API only. So:
--
--   chat_media_trash              paths whose message is gone (a queue, no
--                                 member data beyond the path)
--   triggers on messages          queue the path when a media message is
--                                 deleted, or its path cleared, and nudge the
--                                 sweep once per transaction
--   chat_media_sweep_batch()      for the Edge Function `chat-media-sweep`
--                                 (service role only): the queued paths whose
--                                 object exists, plus every object in the
--                                 bucket no message points at that is older
--                                 than a day (an upload in progress is younger)
--   chat_media_sweep_done(paths)  the function reports what it removed
--   chat_media_sweep_kick()       asks the function to run (pg_net, URL and
--                                 secret from Vault, like push); nothing is
--                                 sent while Vault lacks them
--   pg_cron sweep-chat-media      hourly, the same call: the net under the
--                                 triggers (and the only thing that catches
--                                 abandoned uploads)
--
-- Nobody but the database and the service role touches any of it; the
-- members' policies on the bucket stay as they were.

-- -------------------------------------------------------------- the queue

create table public.chat_media_trash (
  path      text primary key,
  queued_at timestamptz not null default now()
);

comment on table public.chat_media_trash is
  'chat-media objects whose message is gone (deleted, or its sender''s account deleted): removed from storage by '
  'the Edge Function chat-media-sweep, then forgotten here. Only the service role reads it.';

alter table public.chat_media_trash enable row level security;
revoke all on public.chat_media_trash from public, anon, authenticated;

-- ----------------------------------------------------------------- nudging

-- Asks the Edge Function to sweep now. Both Vault values, or nothing is sent;
-- a failure here never blocks what the caller is doing.
create or replace function public.chat_media_sweep_kick()
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'chat_media_sweep_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'chat_media_sweep_secret';
  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then
    return;
  end if;
  perform net.http_post(
    url := v_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sweep-secret', v_secret),
    timeout_milliseconds := 20000);
exception when others then
  raise warning 'chat-media sweep not requested: %', sqlerrm;
end;
$$;

comment on function public.chat_media_sweep_kick() is
  'Asks the Edge Function chat-media-sweep to run (pg_net, after the transaction commits). Needs the Vault values '
  'chat_media_sweep_url and chat_media_sweep_secret; without them it does nothing. Called by the triggers on '
  'messages and by the hourly pg_cron job.';

revoke all on function public.chat_media_sweep_kick() from public, anon, authenticated;

-- ---------------------------------------------------------------- triggers

-- A media message was deleted (its conversation went), or lost its path (its
-- sender deleted her account): the object goes to the queue, and the function
-- is asked once per transaction, however many messages that were.
create or replace function public.messages_media_trash()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  insert into public.chat_media_trash (path) values (old.media_path) on conflict do nothing;
  if coalesce(current_setting('chat_media.kicked', true), '') <> 'on' then
    perform set_config('chat_media.kicked', 'on', true);
    perform public.chat_media_sweep_kick();
  end if;
  return null;
end;
$$;

revoke all on function public.messages_media_trash() from public, anon, authenticated;

create trigger messages_media_trash_delete
  after delete on public.messages
  for each row when (old.media_path is not null)
  execute function public.messages_media_trash();

create trigger messages_media_trash_update
  after update of media_path on public.messages
  for each row when (old.media_path is not null and new.media_path is distinct from old.media_path)
  execute function public.messages_media_trash();

-- --------------------------------------------------- for the function only

-- What to remove now, at most p_limit paths: queued ones whose object exists,
-- then objects no message points at that are older than p_grace. A queued path
-- a message points at again, or whose object is gone, is dropped from the queue.
create or replace function public.chat_media_sweep_batch(
  p_limit integer default 200, p_grace interval default interval '24 hours')
returns text[]
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_paths text[];
begin
  delete from public.chat_media_trash t
   where exists (select 1 from public.messages m where m.media_path = t.path)
      or not exists (select 1 from storage.objects o where o.bucket_id = 'chat-media' and o.name = t.path);

  select coalesce(array_agg(x.path order by x.since), '{}') into v_paths
    from (
      select t.path, t.queued_at as since
        from public.chat_media_trash t
      union
      select o.name, o.created_at
        from storage.objects o
       where o.bucket_id = 'chat-media'
         and o.created_at < now() - p_grace
         and not exists (select 1 from public.messages m where m.media_path = o.name)
       order by 2
       limit greatest(p_limit, 1)
    ) x;
  return v_paths;
end;
$$;

comment on function public.chat_media_sweep_batch(integer, interval) is
  'For the Edge Function chat-media-sweep (service role only): the objects of chat-media to remove now (at most '
  'p_limit): paths queued in chat_media_trash, and objects no message points at older than p_grace (default a '
  'day; a younger one may be an upload whose message is on its way). Never an object a message points at.';

revoke all on function public.chat_media_sweep_batch(integer, interval) from public, anon, authenticated;
grant execute on function public.chat_media_sweep_batch(integer, interval) to service_role;

-- The function removed these objects through the Storage API.
create or replace function public.chat_media_sweep_done(p_paths text[])
returns void
language sql
security definer
set search_path = public, pg_catalog
as $$
  delete from public.chat_media_trash where path = any(coalesce(p_paths, '{}'));
$$;

comment on function public.chat_media_sweep_done(text[]) is
  'For the Edge Function chat-media-sweep (service role only): forgets the queued paths it removed from storage.';

revoke all on function public.chat_media_sweep_done(text[]) from public, anon, authenticated;
grant execute on function public.chat_media_sweep_done(text[]) to service_role;

-- -------------------------------------------------------------- scheduling

create extension if not exists pg_cron;

-- Scheduling by name is an upsert, so re-running this migration is harmless.
select cron.schedule('sweep-chat-media', '23 * * * *', $$ select public.chat_media_sweep_kick() $$);
