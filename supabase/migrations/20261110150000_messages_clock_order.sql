-- Messages are ordered by created_at (the chat, the inbox's last message, paging). `now()` is the
-- transaction's start time, so two messages written in one transaction (the "connected" line from
-- the accept trigger and a message right after it, or a test that does several steps at once) got
-- the same instant and their order was a coin toss. `clock_timestamp()` advances within the
-- transaction, so every message has its own moment and the order is the order they were written.

alter table public.messages alter column created_at set default clock_timestamp();
