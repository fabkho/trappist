CREATE OR REPLACE FUNCTION public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  -- The request guard refuses her before this runs; this says it once more for
  -- any path around PostgREST.
  if public.is_banned(v_uid) then
    raise exception 'account_banned' using errcode = 'insufficient_privilege';
  end if;
  if p_endpoint is null or p_endpoint !~ '^https?://[^[:space:]]+$' or char_length(p_endpoint) > 2000
     or p_p256dh is null or p_p256dh !~ '^[A-Za-z0-9_=-]{40,200}$'
     or p_auth is null or p_auth !~ '^[A-Za-z0-9_=-]{16,64}$' then
    raise exception 'push_subscription_invalid' using errcode = 'check_violation';
  end if;

  -- One device, one address: if the member before her on this device left it
  -- behind, it is hers now (and new to her). Only for the device itself: it
  -- presents the same keys, as the browser's subscription is the same one.
  -- Somebody else's endpoint with other keys is left alone without a word,
  -- so knowing an address is not enough to take it over.
  insert into public.push_subscriptions as s (profile_id, endpoint, p256dh, auth, user_agent)
  values (v_uid, p_endpoint, p_p256dh, p_auth, left(nullif(btrim(p_user_agent), ''), 500))
  on conflict (endpoint) do update
    set profile_id   = excluded.profile_id,
        p256dh       = excluded.p256dh,
        auth         = excluded.auth,
        user_agent   = excluded.user_agent,
        created_at   = case when s.profile_id = excluded.profile_id then s.created_at else now() end,
        last_used_at = now()
    where s.profile_id = excluded.profile_id
       or (s.p256dh = excluded.p256dh and s.auth = excluded.auth);

  -- At most push_devices_max() devices; the longest unused go.
  delete from public.push_subscriptions
   where id in (select id from public.push_subscriptions
                 where profile_id = v_uid
                 order by last_used_at desc, created_at desc
                 offset public.push_devices_max());
end;
$function$
;
