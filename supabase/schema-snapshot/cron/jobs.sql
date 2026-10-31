-- birthday-push
select cron.schedule('birthday-push', '0 6,7 * * *', $job$ select public.birthday_push_run() $job$);

-- feed-polls-close
select cron.schedule('feed-polls-close', '*/5 * * * *', $job$ select public.feed_polls_close() $job$);

-- purge-abandoned-signups
select cron.schedule('purge-abandoned-signups', '0 * * * *', $job$ select public.purge_abandoned_signups() $job$);

-- refresh-screens-tmdb
select cron.schedule('refresh-screens-tmdb', '17 4 3 * *', $job$ select public.screens_refresh_kick() $job$);

-- resend-push-events
select cron.schedule('resend-push-events', '* * * * *', $job$ select public.push_events_resend() $job$);

-- sweep-chat-media
select cron.schedule('sweep-chat-media', '23 * * * *', $job$ select public.chat_media_sweep_kick() $job$);

-- sweep-push-events
select cron.schedule('sweep-push-events', '17 3 * * *', $job$ select public.purge_push_events() $job$);
