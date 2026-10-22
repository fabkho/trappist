# Group chats: from a buddy read and by hand (plan)

Plan and mock only, no app code, no migrations. Mock: [`docs/design-sketches/groups.html`](../design-sketches/groups.html)
(renders: `cd web && node scripts/design-sketches.mjs groups`, one PNG per phone with
`node ../docs/design-sketches/groups-shots.mjs <out>`). Request: the owner, 2026-10-20. Read with SPEC.md §4.4 and §9,
[feed.md](feed.md) (the book posts, „Wer liest mit?“) and the base's README (`@fabkho/ui` v0.6.1). The UI-base plan that this
builds on is finished and removed from main (#310); its rules (the dependency cap, „Built on top of the chat“) are quoted from
`git show 390cb8a^:docs/ui-layer-plan.md`.

SPEC.md §9 says **„No group chat. Deferred past v1 entirely … avoids the question of who owns a group.“** This plan answers that
question; the owner decided to replace it (D0).

## Decisions (owner, 2026-10-22)

The owner answered „y“ to the fifteen questions of the first draft, each with its recommended answer, and added two points (D15, D16).
The body of the plan refers to them as D0–D16.

- **D0 · Group chats replace SPEC §9 „No group chat“**, with the rules below (who runs a group, the size cap, moderation).
- **D1 · A buddy read becomes a group by the hybrid H** (§ [Buddy reads](#buddy-reads-three-ways-from-a-call-to-a-chat)): the author allows it when
  posting („Gruppenchat für alle, die mitlesen“, on by default), **each joiner steps in herself** with „Gruppenchat beitreten“ after „Ich bin dabei“,
  late joiners at any time; the author is the admin.
- **D2 · History for someone who comes later:** **buddy-read groups show the whole history** (the read's room: everything said since the chat began
  stays visible to a later joiner, like a Telegram group or a Discord channel); **groups made by hand start at her joining** (WhatsApp, Signal).
  One column, `chat_groups.history`, set when the group is made.
- **D3 · Adding people by hand: direct add, only from her own connections, only by admins.** The added member gets a push („Mira hat dich zur
  Gruppe „Krimi-Runde“ hinzugefügt.“) and can leave at once. A setting „Wer darf mich zu Gruppen hinzufügen?“ only if members ask for it.
- **D4 · At most 30 members** (her included), checked in the database. It also bounds the live fan-out and the push cost.
- **D5 · Two roles, `admin` and `member`.** The creator (the call's author for a buddy read) is the first admin; an admin may make another member
  admin; when the last admin leaves, deletes her account or is banned, the longest member becomes admin. Only admins rename, change the picture,
  add and remove.
- **D6 · A block inside a group follows the Feed's rule:** nobody is removed, nothing is said; the two stop seeing each other inside the group
  (messages, reactions, system lines about the other, both ways); everybody else sees both.
- **D7 · The Orga and a reported group message:** 1:1 stays as SPEC §9 (M5) says („The Orga cannot read chats, not even reported ones“); for groups
  the one reported message goes with the report as an excerpt, so the Orga can judge and hide it. Nothing else of a group reaches the Orga.
- **D8 · Leaving:** a quiet system line for everyone („Lena hat die Gruppe verlassen.“); the group disappears from her list and she cannot read it
  any more; her messages stay, under her name.
- **D9 · No read receipts in groups** („Gelesen“ stays 1:1). A „gesehen von“ face stack may come later.
- **D10 · The book card in 1:1 and in groups**, three kinds: „Lese gerade“, „Gerade beendet“, „Stelle“. „Lese ich als Nächstes“ and „Wer liest mit?“
  stay Feed-only.
- **D11 · The group picture comes after the core** (G9). Until then a buddy group shows its book's cover, a group made by hand two members' faces.
- **D12 · Push:** a new switch „Nachrichten in Gruppen“ (on); mute per group „8 Stunden“ / „1 Woche“ / „Immer“; a muted group shows its unread count in
  the list but lights neither a push nor the dot on Friends.
- **D13 · A group made by hand has her and at least two others.**
- **D14 · No phone sharing in groups** („Nummer teilen“ stays 1:1).
- **D15 · „Gruppenchat beitreten“ appears only after she tapped „Ich bin dabei“**, under „Du bist dabei“: never before, never for a member who has not
  joined the read, and gone again when she takes „Ich bin dabei“ back (§ UI, G6's tests).
- **D16 · When a buddy read's group comes into being:** lazily, on the first „Gruppenchat beitreten“ (§ [When the group is created](#when-the-group-is-created)).

## Open questions

New points only; everything above is decided.

1. **May the author close her call's chat later?** Recommended: **yes**, from her post's „⋯“: „Keine neuen Mitglieder im Gruppenchat“ (and back).
   It only stops new joiners stepping in; a group that exists goes on unchanged (§ When the group is created). The plan builds it in G6 unless the
   owner says no.
2. **The Supabase plan once groups are used.** Photos in groups multiply egress by the group's size, and the Free plan's 5 GB are already exceeded
   (§ Storage). Recommended: **decide after the first month** of real groups, from the dashboard's egress and Realtime numbers; Pro is $25 a month.

## The recommendation in three sentences

Groups become a third kind of conversation in the existing chat (`conversations.kind = 'group'` with a membership table), so the send queue,
photos, GIFs, voice, replies, reactions, the private bucket, the sweep and the live channel are reused instead of rebuilt, and every
1:1 rule keeps working untouched. A buddy read's group comes into being when the first joiner taps „Gruppenchat beitreten“ (shown only after „Ich bin
dabei“); every later joiner steps in herself, the author is its admin and is told by a push; a group made by hand is created from „Neue Gruppe“ in
Friends with her connections, added directly. A book card (`messages.kind = 'book'`) shares her progress, a finished book or a passage in
any chat, drawn by the Feed's book pieces turned into props-only components.

## What exists today: the 1:1 chat, end to end

| Layer | What it is | Where |
|---|---|---|
| Tables | `conversations` (one per accepted connection; since #21 it names its two members itself, `member_a` < `member_b`, `on delete set null`; `kind` `connection` \| `host`; `last_message_at` kept by trigger). `messages` (`kind` text \| phone_share \| system \| media; `sender_id` → profiles `set null` (anonymised); `client_id` unique per sender; `read_at` = the *other* member read it; media columns; `reply_to`). `message_reactions` (one per member and message, six emoji). | `20261110120000_conversations.sql`, `20261201140000_account_deletion.sql`, `20261215120000_host_and_ban.sql`, `20270112120000_chat_media.sql`, `20270305120000_klipy_gifs.sql`, `20270310120000_chat_voice.sql`, `20270224120000_message_reactions.sql`, `20270327120000_message_reply.sql` |
| Gates | `visible_between(viewer, member)` = both complete, no block either way, neither banned (latest: host_and_ban). `conversation_partner(conv)` = the other member if the caller may **write** (party, accepted connection or host conversation, nobody departed, visible both ways). `conversation_party(conv)` = may **read** (partner, or departed and she is not banned). Both policies (`conversations_select_parties`, `messages_select_parties`) ask `conversation_party`. Members never write the tables. | host_and_ban.sql:351–389 |
| Writes | `post_message(…)` (one per sender at a time: advisory lock; idempotent on `client_id`; partner gate; reply in the same conversation; 30 a minute; stamped after the conversation's newest message under a per-conversation lock), behind `send_message`, `share_phone`, `send_media`, `send_voice`. `mark_read(conv, up_to)` sets `read_at` on the other's messages. Reactions are written straight into the table under RLS. | `20270327120000_message_reply.sql` |
| Reads | `conversation_messages(conv, before, limit, after)` (pages of 50, `after` for the catch-up), `conversation_info`, `conversation_with`, `inbox()` (rows by last activity, last message, `unread`), `inbox_summary()` (the tab dot), the reply fetch reads `messages` by id straight from the table (`data/chat.ts` `message(id)`). | conversations.sql, account_deletion.sql, `web/app/data/chat.ts`, `data/inbox.ts` |
| Live | **One private Broadcast channel per member**, `member:<id>`; only she may join (policy on `realtime.messages`), only the database sends (`realtime.send` in triggers, no insert policy). Events `message.new` (the row, to both members), `message.read`, `message.reaction`, `inbox.changed`, `feed.new`, `feed.comment`. The client keeps one channel per device, resyncs from the tables on rejoin, after a cold start (3 s) and on return to the foreground. | `20261110140000_realtime_member_channels.sql` (+ account_deletion, message_reactions), `web/app/data/realtime.ts`, `stores/realtime.ts` |
| Store and screen | `stores/chat.ts` (1448 lines) is keyed by conversation: threads, the save queue in `localStorage` (optimistic send, retry, `client_id`, Web Locks per tab), uploads, signed URLs, quotes, reactions, drafts; `companions` and `readKey` are the 1:1 parts. `pages/friends/[id].vue` draws `UiChatThread` + `UiBubble` + `UiComposer` from the base, with the head (her face, „Was euch verbindet“), the phone card and the ⋯ menu (block, report). `stores/inbox.ts` + `pages/friends/index.vue` section 3 „Gespräche“: one list by latest message, unread dot inside it. | |
| Push | `messages_push` (after insert) → `push_enqueue(recipient, 'message', sender, conversation, media)` → `push_wanted` (recipient has a device, not banned; actor ≠ recipient, not blocked, not banned; switch `notification_prefs.messages`) → one `push_events` row → `push_events_dispatch` posts each row to the Edge Function `push` (one invocation per row). Copy „Neue Nachricht“ / „Ida hat dir geschrieben.“ (never the text), tag `chat:<conversation>`, tap `/inbox/<id>` (redirects to `/friends/<id>`). The service worker folds a chat's notifications into one („3 neue Nachrichten“). **No mute per conversation.** | `20261220120000_web_push.sql`, latest `push_wanted`/`push_delivery` in `20270331120000_feed_polls.sql`, `push_enqueue` in `20270326120000_feed_comments_push.sql`, `supabase/functions/push/payload.ts`, `web/public/push-sw.js` |
| Blocks | Symmetric and silent: the conversation stays but is unreadable and closed for both while it stands; unblocking brings it back. | `20261201120000_blocks.sql`, SPEC §9 (M4) |
| Bans | Everything of hers disappears at once (`visible_between`), PostgREST's `api_request_guard` refuses her token; nothing is deleted; unban brings it back. | host_and_ban.sql, `20261215140000_orga.sql` |
| Hidden admin | Her existing conversations keep working both ways; she starts nothing new. | `20261229120000_hidden_admin.sql` |
| Reports | `report_member(member, reason, note, conversation)`: 5 per 24 h shared with `report_feed_item`; for a chat only the conversation id is stored — **the Orga never reads a message**. Orga → Meldungen (`pages/orga/meldungen/`). Feed reports carry an `excerpt` and an `item_kind`. | `20261201130000_reports.sql`, host_and_ban.sql:694 |
| Account deletion | The conversation outlives her (read-only, „Gelöschtes Mitglied“); her messages are anonymised by `profiles_before_delete` (number cleared, picture path null); a blocked or already-departed conversation goes with her. Her chat files are removed by the client first (`my_chat_media()`), the rest by the trash and the sweep. | account_deletion.sql, latest `profiles_before_delete` in `20270326120000_feed_comments_push.sql` |
| Storage and egress | `chat-media` private (2–3 MB, path `{conversation}/{sender}/{uuid}.ext`, readable by the conversation's parties, 15-minute signed URLs, cached by the service worker without the signature). Avatars public (`avatars`, a 256 px face). The Free plan's 5 GB egress already showed 7.0 GB cached egress for 20–40 members (2026-10-14). | `20270112120000_chat_media.sql`, `web/app/utils/storageCache.ts`, `web/AGENTS.md` |
| Export | `export_my_data` lists each conversation with all its messages and her reactions. | latest in `20270430120000_profile_dream_city_recommendation.sql` |
| Base | The chat's components are in `@fabkho/ui` since wave 4: `UiChatThread` (runs via a `sameRun` prop; `author` „Groups: leave it, the message is read with its sender“), `UiBubble` (a `sender` prop: a name over the first bubble of a run; `author` for the screen reader; slots `sender`, `body`, `quote`, `reactions`, `meta`; `wide` for a card), `UiComposer` (+ `UiComposerChip`), `UiReactionBar` (emoji, Copy, Reply), `UiVoiceBubble`, `UiGifPicker`, `UiMediaViewer`. The send queue stays in the app (trappist decision 14). | `fabkho/ui` v0.6.1 |

### What generalises from 1:1 to n members, and what must change

| Piece | Generalises as it is | Must change |
|---|---|---|
| `messages` row, kinds, media, reply, `client_id`, ordering | yes: a group message is a message | `kind` += `book`; system lines get `actor_id` / `subject_id` (who added whom) |
| `post_message` (lock, idempotency, rate, order) | yes | the write gate: `conversation_partner(conv) is null` → `not conversation_writable(conv)` (1:1: the partner rule; group: an active member) |
| Read gate | the idea | groups are read **only through set-based security-definer reads** (`group_messages_readable`) that apply her history window and the block filter once; the table policy gives group rows no direct read (the Feed's `feed_comments_readable` pattern, r10 audit) |
| Unread | `unread` per row, `unread_total` | `read_at` per message means „the other one read it“, which has no meaning for n readers: groups get a **cursor per member** (`chat_group_members.last_read_at`); `mark_read` moves it |
| Live | the one channel per member, the events, resync | the triggers fan out to every active member's topic (minus blocked pairs), not to `member_a`/`member_b`; new `group.changed` |
| Store and queue | threads, queue, uploads, quotes, reactions, drafts are per conversation already | `ConversationInfo` becomes `direct \| group`; runs keyed by sender (the thread's `sameRun` prop); no `readKey` in groups; `companions` only for 1:1 |
| Page | `UiChatThread`, `UiBubble`, `UiComposer` | the head, the top bar's title and ⋯ branch for a group; names over runs; a face beside the last bubble of a run (an additive `UiBubble` slot) |
| Push | the pipeline, copy, tag, the service worker's folding | a kind `group_message` (title = the group's name), mute, a set-based enqueue, one function call per message instead of one per recipient |
| Blocks, bans, deletion, export | the rules | groups apply them per pair and per member (below) |
| Reports | the sheet, reasons, the limit | a message report with an excerpt (D7) |

**Why one table and not separate `group_messages`:** a second message table would copy the queue, the four send functions, media policies,
the sweep, reactions, replies, push and the export, and every later chat feature would be built twice. With groups in `conversations`
(`member_a`, `member_b`, `connection_id` all null, enforced by a check), **every existing 1:1 path filters groups out by itself** (they all
ask `auth.uid() in (member_a, member_b)`), so groups are invisible to 1:1 code until a group branch is written on purpose. The one
1:1 helper that would misread a group is `conversation_departed(v)` (null members = departed): it gains `v.kind <> 'group' and …`.

## Buddy reads: three ways from a call to a chat

Today: a book post of status `buddy` („Wer liest mit?“), the button „Ich bin dabei“ (`join_book_read`, `feed_book_joins`), the sheet „Wer liest
mit?“ (`feed_book_joiners`) with the line „Ein Gruppenchat für alle, die mitlesen, kommt später.“ (`copy/feedBook.ts` `joiners.chatSoon`;
`docs/parity.md` „Not here yet“). A call is visible to „Alle“ (every member) or „Nur Freunde“ (the author's connections), so **joiners are not
necessarily connected with each other**; they already see each other in the joiners sheet (minus blocks, bans, hidden admins).

| | **(a) The author makes the group** | **(b) Automatic: „Ich bin dabei“ = in the chat** | **H (recommended): the author allows it, each joiner steps in** |
|---|---|---|---|
| How | Under her call (and in „Wer liest mit?“) the author taps „Gruppenchat starten“, ticks joiners (all ticked), names it | The first join opens a group (author + joiner); every later „Ich bin dabei“ adds the joiner | When posting the call the author leaves „Gruppenchat für alle, die mitlesen“ on (default). A joiner sees „Gruppenchat beitreten“ only after „Ich bin dabei“ (D15); the first tap creates the group with the author as admin (D16), every later tap adds the joiner (a system line says so) |
| Consent of the author | explicit, per person | none beyond posting | explicit, once (the switch) |
| Consent of the joiner | none: she is added by the author | implied: one button means two things (signal interest *and* join a chat with strangers) | explicit, her own tap; joining the read stays a light signal |
| Who sees whom | joiners already see each other (sheet); the chat adds messages | same | same |
| Blocks, bans | per pair (D6), as in all three | same | same |
| Leaving | she leaves the chat; the call keeps her | leaving the call = leaving the chat? (two things on one button again) | leaving the chat keeps her in the call; leaving the call also leaves the chat (a confirm says so) |
| Late joiners | wait until the author adds them (a push to the author per join would be needed) | in at once | in when they want, without anybody's action |
| Removed by an admin | stays out | would be re-added by the next tap: needs a „removed“ state anyway | stays out (`left_reason = 'removed'`), still counted in the call |
| The author withdraws the post | group stays (it is hers) | group stays, no entry point | group stays, writable, loses its link to the call (history kept, admins may add their own connections), a system line says the call is gone |
| The Orga hides the call | no effect on the group | no new members | no new members; the group itself is untouched (the Orga does not reach into chats) |
| Friction | high: the author is a bottleneck, the read stalls when she is busy | none | one tap per joiner |
| Risk for a small trust-based community | an author who forgets; somebody left out by accident reads as exclusion | an unwanted chat; fewer joins because joining now costs a chat | an „Alle“ call can bring in somebody the author would not pick (admin can remove; a block hides per pair) |

**Decided: H** (D1). It is the only one where both sides say yes with one tap each, late joiners need nobody, and „Ich bin dabei“ keeps its
current, light meaning (the count on the card stays honest: people who read, not people who chat). The author's control is the switch at posting
time plus the admin role (remove, mute, leave). What (a) offers on top, choosing *which* joiners, is exclusion in a community built on trust.

Rules of H, all in the database:

- `feed_book_posts.group_chat boolean not null default true`: the composer's switch, and later the post's „⋯“ (open question 1).
- `enter_book_chat(post)`: she may read the post and **has joined it** (a `feed_book_joins` row; D15), or she is its author coming back after she
  left her group; the switch is on, she was not removed from the group, the group is not full. It creates the group on the first call (below) and
  adds her on every later one. Idempotent; returns the conversation. The author needs no call of her own: she is put in when the group is created.
- `leave_book_read(post)` also leaves its group (one statement, a `group_left` line); `leave_group` does not touch the call.

### When the group is created

**Lazily, on the first „Gruppenchat beitreten“** (D16). No group for a call nobody joins, no chat with one member in the author's list.

- **The first tap.** `enter_book_chat(post)` runs in one transaction under an advisory lock on the post (`book_chat:<post>`, the way `post_message`
  serialises a conversation). Without a group yet, it inserts the conversation (`kind = 'group'`), `chat_groups` (`source_post_id` = the post,
  `history = 'all'`, title and `book` from the call, `created_by` = the author), the author as `admin` and the joiner as `member`, the line
  `group_created` with the joiner as actor („Lena hat den Gruppenchat eröffnet.“), and the push `group_added` to the author („Lena hat den
  Gruppenchat zu deinem Aufruf „Effi Briest“ eröffnet.“). From then on the group stands in the author's list and her card says „Gruppenchat öffnen“.
- **Two joiners at once.** The lock puts them in a row: the first creates, the second finds the group and is added (`group_joined`, „Sofia ist
  dazugekommen.“). `chat_groups.source_post_id unique` is the backstop: an insert that ever loses on that key reads the existing group and adds
  her to it instead (`on conflict (source_post_id) do nothing` + a select, inside the same function). A second tap of the same joiner returns the
  same conversation.
- **Before the first joiner.** The author cannot open the chat alone: her words for the read are the post itself (the call's text and its start
  day), which is not reason enough for a chat with one member. Under her call she sees the quiet line „Noch niemand im Gruppenchat“ until the first
  joiner steps in; then the push, the group in her list, „Gruppenchat öffnen“. Later joiners do not push her (their system line is enough).
- **The author closes it later** (open question 1): her post's „⋯“ „Keine neuen Mitglieder im Gruppenchat“ (`set_book_chat(post, false)`, the author
  only) hides „Gruppenchat beitreten“ for those not in yet and makes `enter_book_chat` refuse (`book_chat_closed`, „Zu diesem Aufruf kommt gerade
  niemand neu in den Gruppenchat.“). A group that exists **stays as it is**, not archived and not read-only: it is its members' conversation now; the
  author may leave it (D5's handover). Without a group yet, none is made. Turned on again, stepping in works again.
- **The post deleted** (by her, by the Orga, or with her account): `source_post_id` → null (`on delete set null`) and the line `call_gone` („Der
  Aufruf im Feed wurde gelöscht. Die Gruppe bleibt.“). The group stays writable with its whole history; nobody new comes in through the call;
  admins may add their own connections as in a group made by hand (D3).
- **The post hidden by the Orga:** the link stays, but „Zum Aufruf“ shows only to a member who may read the post (`group_info`), and nobody steps in
  while it is hidden (`enter_book_chat` asks `feed_post_visible`). The group goes on; the Orga does not reach into chats, a message that is the
  problem is reported (D7). Unhiding opens the door again.
- **The author leaves, is banned or deletes her account:** the longest member becomes admin (D5). After leaving she is still the call's author and
  may step in again as a member („Gruppenchat beitreten“ on her card; she was not removed). Banned: everything of hers vanishes as everywhere, her
  post with it, so nobody new steps in until an unban. Account deleted: her post goes with her (as above), `created_by` becomes null.
- **Joiners from before the release.** Every existing call has `group_chat = true` (the column's default: the sheet promised „kommt später“). A
  member who joined such a read sees „Gruppenchat beitreten“ under „Du bist dabei“ from the release on; nobody is put into a chat she did not step
  into, and no push announces it („Was ist neu“ does).

**Against creating it at posting time:** it would let the author write a welcome before anyone comes and give every call its chat at once; but every
call, also the many nobody joins, would leave a chat with one member in the author's list, inbox query, export and push settings, and each joiner
still has to step in herself (D1). Lazy creation costs one race (the lock and the unique key) and is simpler for everybody else.

## Groups made by hand

From Friends → „Gespräche“ → „Neue Gruppe“: pick at least two of her connections (D13), give a name (1–60), optionally a picture (package G9).
`create_group(title, members[], client_id)`: she is complete, not banned, not hidden; each member an accepted connection of hers whom she may see both ways;
2–29 others; 10 groups per 24 h; idempotent on `client_id`. `history = 'since_join'` (D2). Everybody is in at once (D3), with a
push „Mira hat dich zur Gruppe „Krimi-Runde“ hinzugefügt.“ Groups sit in the same list as the 1:1 chats, ordered by their last message.

## Data model

All new tables: RLS on, `revoke all … from anon, authenticated`, no direct grants; reads and writes through security-definer functions
(`set search_path = public, pg_catalog`), errors are keys the app words (`translateChatError`). Every new foreign key gets its index
(`20270410130000_foreign_key_indexes.sql`, `audit_advisors_test.sql`). `conversations`, `messages` and `push_events` are hot tables:
each migration opens with `set lock_timeout = '3s'; set statement_timeout = '60s';` (repo `AGENTS.md`).

```sql
-- conversations: a third kind
alter table public.conversations
  drop constraint conversations_kind_known,
  add constraint conversations_kind_known check (kind in ('connection', 'host', 'group')),
  add constraint conversations_group_shape check (
    kind <> 'group' or (member_a is null and member_b is null and connection_id is null));
-- conversation_departed(v): v.kind <> 'group' and (…as today…)

create table public.chat_groups (
  conversation_id uuid primary key references public.conversations on delete cascade,
  title           text not null check (char_length(title) between 1 and 60),        -- trimmed by the functions
  photo_path      text,                -- G9: bucket chat-group-photos, '{conversation}/photo-<ms>.jpg' (+ a -256 face)
  history         text not null check (history in ('all', 'since_join')),
  created_by      uuid references public.profiles on delete set null,
  source_post_id  uuid unique references public.feed_book_posts (post_id) on delete set null,  -- the buddy-read call
  book            jsonb,               -- the call's book, a snapshot: {title, author, cover, isbn}; same checks as feed_book_posts
  client_id       uuid,
  created_at      timestamptz not null default now(),
  unique (created_by, client_id)
);

create table public.chat_group_members (
  conversation_id uuid not null references public.chat_groups on delete cascade,
  member_id       uuid not null references public.profiles on delete cascade,
  role            text not null default 'member' check (role in ('admin', 'member')),
  added_by        uuid references public.profiles on delete set null,          -- null: she stepped in herself (buddy read)
  joined_at       timestamptz not null default clock_timestamp(),
  left_at         timestamptz,
  left_reason     text check (left_reason in ('left', 'removed')),
  last_read_at    timestamptz,                                                -- the unread cursor
  muted_until     timestamptz,                                                -- 'infinity' = „Immer“
  primary key (conversation_id, member_id),
  check ((left_at is null) = (left_reason is null))
);
create index chat_group_members_active_idx on public.chat_group_members (member_id) where left_at is null;

-- messages: system lines name people; the book card
alter table public.messages
  add column actor_id   uuid references public.profiles on delete set null,  -- system lines only: who did it
  add column subject_id uuid references public.profiles on delete set null,  -- system lines only: to whom
  add column book       jsonb;                                               -- kind = 'book' only
-- messages_kind_known += 'book'; messages_system_key += the group keys below; actor/subject only on system lines;
-- (kind = 'book') = (book is not null) and public.message_book_valid(book); a book message's body = her optional words (≤ 2000)
```

- **Membership is a row per member and group**, kept after she leaves (`left_at`, `left_reason`): the „removed“ rule needs it, and coming
  back is an update (new `joined_at`). The cap (30) and the last-admin rule are checked in the functions under an advisory lock per group.
- **System lines** (`kind = 'system'`, `sender_id` null as today, `body` a key): `group_created` (actor: who made it; for a buddy read its first joiner), `group_added` (actor adds subject),
  `group_joined` (subject stepped in), `group_left`, `group_removed`, `group_renamed`, `group_photo`, `group_admin` (subject is admin now),
  `call_gone`. The app words them from the ids, „Du“/„dich“ for herself, „Gelöschtes Mitglied“ for a null.
- **A buddy group's book** is a snapshot (`chat_groups.book`) so the group keeps its cover and title when the call is deleted, and the „Lesestand“
  sheet is prefilled with it.
- `messages.read_at` stays the 1:1 receipt and is never set in a group.

## Who sees what

One helper decides membership, everything asks it:

```sql
-- security definer, stable; internal (not granted)
public.group_member_active(p_conversation uuid, p_member uuid) returns boolean
  -- a row with left_at null, the member's profile complete, not banned
public.conversation_writable(p_conversation uuid) returns boolean   -- granted to authenticated
  -- 1:1: conversation_partner(p_conversation) is not null (unchanged); group: group_member_active(p_conversation, auth.uid())
public.group_messages_readable(p_conversation uuid) returns setof public.messages   -- internal, set-based
  -- none unless she is an active member; then the conversation's messages
  --   created at or after her joined_at when history = 'since_join' (all when 'all'),
  --   whose sender is null (a system line, a deleted member) or visible to her both ways (visible_between: no block, not banned),
  --   system lines whose actor and subject are null or visible to her
```

| Who | In a group |
|---|---|
| An active member | reads per the window and the block filter; writes; reacts; sees the members she may see (count = what she sees, as the Feed counts joiners) |
| A member who left or was removed | reads nothing any more, the group leaves her list; her own messages stay for the others, under her name; her export keeps them |
| Two members with a block (either way) | neither sees the other's messages, reactions or system lines about her; she is left out of the member list for the other; replies quoting a hidden message show „Nachricht nicht verfügbar“; no push from the other; nobody is told. An admin can still add a member whom another member blocked (refusing it would tell the admin about a block) |
| A banned member | everything of hers disappears for everybody (as everywhere); her membership row stays, unban brings it back. If she was the only admin, `ban_member` makes the longest member admin |
| A member who deletes her account | her membership goes with her (cascade), her messages stay anonymised („Gelöschtes Mitglied“, by today's trigger), a group she was the last admin of gets one, a group left with nobody is deleted (messages and files through the trash and the sweep) |
| A hidden admin | cannot create, enter or be added (`group_member_hidden`, like `feed_author_hidden`); groups she was in before keep working, as her 1:1 chats do |
| An incomplete profile | nothing (Friends is locked; the functions refuse) |
| The host | an ordinary member; her right to open a 1:1 chat without a connection does not extend to groups |
| The Orga | reads nothing of a group; a reported message reaches her with its excerpt (D7) |

**Tables:** no select on `chat_groups` / `chat_group_members`; the `messages` select policy keeps 1:1 as it is and returns no group row
(`conversation_party` stays a 1:1 rule); group messages, reactions and members are read through the functions below, so the window and the
block filter are computed once per call, not per row. **Storage:** `chat_media_readable(name)` for a group path = a message with that
`media_path` she may read (`messages_media_path_idx` is unique), or her own upload; `chat_media_writable` = active member, her own folder.

## RPCs

All `security definer`, revoke `public`/`anon`, grant `authenticated` unless internal.

| Function | Package | What |
|---|---|---|
| `create_group(p_title, p_members uuid[], p_client_id)` | G1 | see „Groups made by hand“; returns the conversation id |
| `add_group_members(p_conversation, p_members uuid[])` | G1 | admin; each her connection, visible both ways, not active already; a removed member may be added back by an admin; cap; `group_added` lines; push `group_added` |
| `remove_group_member(p_conversation, p_member)` | G1 | admin, not herself; `left_reason = 'removed'`; `group_removed` line; `group.changed` to her too |
| `leave_group(p_conversation)` | G1 | own row; last admin → the longest member; nobody left → the group is deleted |
| `rename_group(p_conversation, p_title)`, `set_group_admin(p_conversation, p_member, p_admin bool)` | G1 | admin; at least one admin stays |
| `group_info(p_conversation)` | G1 | title, picture, book, source post (if she may read it), history, her role, `muted_until`, member count, members `[{id, name, avatar_path, updated_at, role, joined_at}]` she may see, `can_manage` |
| `conversation_messages(…)`, `conversation_message(p_id)` (new: the reply fetch), `conversation_reactions(p_conversation)` (new) | G1 | one entry for both kinds; groups through `group_messages_readable`; the data layer's `from('messages')` / `from('message_reactions')` reads move to these |
| `send_message`, `send_media`, `send_voice` | G1 | unchanged signatures; the gate inside `post_message` becomes `conversation_writable`; `share_phone` refuses a group (`message_phone_group`) |
| `mark_read(p_conversation, p_up_to)` | G1 | group: `last_read_at = greatest(last_read_at, up_to)`; `message.read` to her own topic only |
| `inbox()`, `inbox_summary()` | G2 | group rows beside 1:1 rows: `kind`, `title`, `photo_path`, `book_cover`, `faces` (two members other than her, for the pair), `member_count`, last message with its sender's first name, `unread` (after her cursor, not hers, not system, visible senders), `muted`; a muted group's unread does not count for the tab dot |
| `enter_book_chat(p_post)`, `set_book_chat(p_post, p_open)` | G6 | see „Buddy reads“ and „When the group is created“; `feed_book` / `feed_post` also answer `group_chat`, `group_id` (when one exists) and `in_group` for the card |
| `set_group_mute(p_conversation, p_until)` | G5 | own row; null = sound on, `'infinity'` = always |
| `send_book(p_conversation, p_book jsonb, p_body, p_client_id, p_reply_to)` | G7 | a book card in any conversation she may write into; cover path from the `books` function (`{store}`), as for a Feed book post |
| `set_group_photo(p_conversation, p_path)` | G9 | admin; the object in the group's folder, uploaded, unused; the old one to the trash |
| `report_chat_message(p_message, p_reason, p_note)`, `admin_hide_message(p_id)`, `admin_unhide_message(p_id)` | G8 | message she may read; the excerpt; 5 per 24 h shared; the Orga hides one message (`messages.hidden_at`, „Von der Orga ausgeblendet.“) |

Rate limits: messages as today (30 a minute per sender, all conversations together); `create_group` 10 per 24 h; additions 60 per 24 h.

## Realtime

**Fan-out to the members' own topics, not a topic per group.** The database already sends every chat event to `member:<id>`, the one
channel each device holds. A group message is sent to each active member's topic, skipping a member who has a block with the sender
(`group_member_topics(conversation, actor)`); the payload is the row, as today, so nothing has to be read again.

| | Topic per group (`group:<id>`, Supabase's room pattern) | Fan-out to `member:<id>` (recommended) |
|---|---|---|
| Sends per message | 1 | n ≤ 30 (small rows in `realtime.messages`, dropped with their daily partition) |
| Deliveries counted against the quota | n (one per listening device) | at most n (one per listening device; a member with the app closed receives nothing) |
| The chat list and the tab dot | need the group's events too: either a channel per group, all the time (100 channels per connection, a join per group on every iOS resume), or a second nudge to the member topics anyway | free: the list already listens to `member:<id>` |
| A member removed or leaving | Realtime checks the policy when she joins: her open channel goes on receiving until it rejoins | the next message is not sent to her |
| A block inside the group | the same payload reaches everybody: either it leaks to the device of the one who blocked, or it carries no content and every listener reads the message again through the RPC (n reads per message on a database whose CPU forty members already saturated) | the trigger skips that pair |

New and changed events: `message.new` and `message.reaction` (fan-out as above), `message.read` (group: only to her own other devices),
`group.changed {conversation_id}` (members, name, picture, roles; to every active member and to one who was just removed: her list drops the
row). Limits (supabase.com/docs/guides/realtime/limits, read 2026-10-20): Free 200 concurrent connections, 100 messages a second, 2 M a month,
256 KB a payload, 100 channels per connection; Pro 500 / 500 / 5 M (then $2.50 per million). Connections do not change (one per device). A
message in a group of 30 is up to 30 deliveries in one second, so three messages in the same second in the largest group reach the Free
plan's 100 a second: G2 sends such a burst on the local stack and reads the tenant's limit, and the cap (D4) is the lever. Revisit a topic
per group only if groups grow past ~50 or need typing indicators.

## Push and mute

- **New kinds** (`push_events.kind`): `group_message` (to every active member but the sender: not muted, not blocked with the sender, switch
  `notification_prefs.groups` on) and `group_added` (to the member who was added, and to a call's author when its first joiner opens the group;
  same switch). Never the text: the title is the group's name (member-chosen words, not a message), the body names the sender and the kind.
- **Copy** (`functions/push/payload.ts`): title „Krimi-Runde“; „Mira hat geschrieben.“ · „Mira hat ein Foto geschickt.“ · „Mira hat ein GIF
  geschickt.“ · „Mira hat eine Sprachnachricht geschickt.“ · „Mira hat ihren Lesestand geteilt.“ · „Mira hat ein Buch beendet.“ · „Mira hat eine
  Stelle geteilt.“ (the last three in 1:1 too, with the title „Neue Nachricht“); added: title „Neue Gruppe“, „Mira hat dich zur Gruppe
  „Krimi-Runde“ hinzugefügt.“ / to a call's author „Lena hat den Gruppenchat zu deinem Aufruf „Effi Briest“ eröffnet.“ Tag `chat:<conversation>`
  (the service worker's folding works as for 1:1), tap `/friends/<conversation>`.
- **Mute** per group on her membership row: „8 Stunden“, „1 Woche“, „Immer“, „Ton an“. A muted group shows its unread count in the list,
  sends no push and does not light the Friends dot (WhatsApp's way).
- **Einstellungen** → Benachrichtigungen → the chat group gains „Nachrichten in Gruppen“ (on), with the footnote „Einzelne Gruppen stellst du in
  der Gruppe stumm.“
- **One function call per message, not per recipient.** Today `push_events_dispatch` posts every row to the Edge Function on its own; a
  group message to 20 offline members would be 20 invocations (the Free plan has 500 k a month and the audit of 2026-10-14 counted ~14 k a day).
  The group trigger inserts all its recipients in **one** statement, and the dispatch becomes a statement trigger (`referencing new table`)
  that posts `{event_ids: [...]}` once; the function takes both shapes (deploy it first, as for the batch covers). A 1:1 message stays one row,
  one call.

## The book card: `messages.kind = 'book'`

| | |
|---|---|
| Where | any conversation she may write into: 1:1 and groups (D10) |
| Payload (`messages.book`) | `{status: 'reading' \| 'finished' \| 'quote', title, author?, cover?, isbn?, progress_page?, page_count?, rating?, verdict?, quote?, quote_page?}`; `body` = her optional words (≤ 2000) |
| Validation in the database | `message_book_valid(jsonb)` (immutable SQL, in the `messages` check): the same limits and shapes as `feed_book_posts` (title 1–200, author ≤ 200, cover `^books/[0-9a-f]{32}\.(jpg\|png\|webp)$`, ISBN, page 1–10000 and ≤ the count, page only while reading, stars 1–5 and verdict ≤ 140 only when finished, quote 1–400 and its page only for a passage), no other keys. Why jsonb and not columns or a satellite table: the realtime payload (`to_jsonb(new)`), the save queue's job, the export and the reply quote carry it with the row; the Feed's book posts chose a satellite table because five statuses' fields would have made `feed_posts` a grab bag, while a message has one optional block |
| Sending | `send_book(…)` through `post_message` (queue, retry, idempotency, rate as every message); the cover is our copy (`books` function `{store}`, 6 s at most, else the cloth), done before the job is queued |
| Composer | a chip „Lesestand“ next to „Foto“ / „GIF“ (`UiComposerChip`) opens a sheet „Lesestand teilen“: the book (prefilled with a buddy group's book, else „Buch suchen“ → `BookSearchPalette`), the three status pills and their fields (the Feed's `FeedBookFields`, generalised), „Deine Worte (optional)“, „Senden“ |
| Bubble | `UiBubble` with `wide` and the `body` slot (as the phone card): the Feed's reading card, finished card or passage panel, sized for the bubble, her words under it; a tap on the book opens the book sheet (`ProfileBookSheet`) |
| Chat list preview | „Lesestand: Middlemarch, S. 120“ · „Beendet: Middlemarch ★★★★☆“ · „Stelle: Middlemarch“ (in a group with the first name: „Mira: Lesestand: …“) |
| Reply | the quote reads like the preview; answering a card is answering a message |
| Reaction | the same six; a ❤️ on a finished book is a reaction like any other |
| Push | „Mira hat ihren Lesestand geteilt.“ / „… ein Buch beendet.“ / „… eine Stelle geteilt.“ |
| Export | her book messages with the payload |
| Later | „Wo stehen alle?“ in a buddy group's info (each member's latest page of the group's book, from her last `reading` card); a spoiler veil for a passage ahead of her page (the base plan's „Spoiler veil“) |

**What the Feed and the chat share:** the pure data (`data/feedBook.ts` → a framework-free `data/bookMoment.ts`: the type, `bookProgress`, `starsText`,
`pageNumber`, the draft and its problems, `bookPayload`; the Feed re-exports), the copy (`feedBook.status`, `card`, `quote`, `composer`), and the
components turned props-only (they take a `post` and call `useFeedStore` today): `BookReadingCard`, `BookQuotePanel` and `BookFields` in
`components/book/`, with `open-book` / `open-quote` emits; the Feed's `FeedBookReading`/`FeedBookQuote` become thin wrappers. `FeedBookCall`
(the call and the joiners) stays the Feed's.

## UI

Mock: `docs/design-sketches/groups.html` (phones g1–g9, both themes). Copy goes into a new `app/copy/groups.ts`; test ids `inbox.*`, `chat.*`,
`group.*`, `groupNew.*`.

- **Chat list** (g1, `pages/friends/index.vue`, section 3): the heading row „Gespräche“ gets the button „Neue Gruppe“ (`UiButton` quiet, `sm`,
  people-plus icon; `inbox.newGroup`) where the count stands; the count moves beside the heading. A group row has the same shape as a 1:1 row:
  in the 40 px face slot the group's picture, or a buddy group's cover (`UiCover xs`, the book's shape tells it apart), or two members' faces
  diagonally (`UiAvatarStack layout="pair"`); the title instead of a name; „Mira: …“ before the last line; a muted group a small bell-off icon after
  the time (`sr-only` „stumm“); the unread dot as today. The face slot opens the group info, the title the chat. The link's name says
  „Gruppe Krimi-Runde, 3 ungelesen“.
- **Group chat** (g2, the same route `/friends/<conversation>`): `UiChatThread` with `sameRun` keyed by sender; on theirs the name over the first
  bubble of a run (`UiBubble sender`, `footnote` `inkMuted` medium: no coloured names, DESIGN §2) and her face (`xs`) beside the last bubble of a run
  (a new additive `UiBubble` slot, below); `author` per message for VoiceOver („Mira: …“); no „Gelesen“. The head: the picture / cover / pair (`xl`),
  the title in the serif, a mono line („Buddy-Read · 6 Mitglieder“ / „Gruppe · 4 Mitglieder“), for a buddy group the book with „Zum Aufruf“. The
  top bar: back, the title once the head scrolled away, an info button („Gruppeninfo“). System lines centred and quiet as today. A member who
  left while it is open sees the composer's place say „Du bist nicht mehr in dieser Gruppe.“ (`UiChatThread notice`).
- **Group info** (g3, `UiSheet` „Gruppe“): the picture and title (admins: „Name ändern“, „Bild ändern“ rows, each a sheet with „Sichern“), a buddy
  group's book (→ book sheet, „Zum Aufruf im Feed“), „Stumm“ (value „Aus“ / „8 Std.“ / „bis Mo., 9:00“ / „Immer“; a sheet with four radio rows and the
  footnote „Du siehst neue Nachrichten weiter in der Liste, ohne Push und ohne Punkt am Tab.“), the eyebrow „6 Mitglieder“ over one row per member
  (face, name, „Admin“ in mono, „Du“; a tap opens her member sheet, where report and block are as today); admins: a ⋯ per row („Zur Admin machen“,
  „Aus der Gruppe entfernen“ → `UiConfirm` „Lena aus der Gruppe entfernen?“ / „Sie sieht die Gruppe danach nicht mehr. Alle sehen, dass du sie
  entfernt hast.“ / „Entfernen“) and „Mitglieder hinzufügen“; at the end „Gruppe verlassen“ (`tone="danger"` → `UiConfirm` „Gruppe verlassen?“ / „Du
  siehst die Gruppe danach nicht mehr. Die anderen sehen, dass du gegangen bist.“ / „Verlassen“). A footnote for members: „Nur Admins ändern Name und
  Bild und fügen Mitglieder hinzu.“
- **Neue Gruppe** (g4, g5): one `UiSheet` with two steps, mobile first. Step 1 „Wer ist dabei?“: a field „Name suchen“ (filters on the phone; the list is
  the 1:1 rows she already has from `inbox()`, her connections, so the picker costs no request), the chosen faces as a row (`UiAvatarStack`) with
  „3 ausgewählt“ (a polite live region), then a `<fieldset>` of native checkbox rows (face, name, city); the action „Weiter“ waits for two, and the
  sentence „Wähle mindestens zwei aus.“ is tied to it (`aria-describedby`). Step 2 „Name und Bild“: the round picture slot „Bild wählen (optional)“
  (G9; the profile's crop), the field „Name der Gruppe“ (60, counter, placeholder „z. B. Krimi-Runde“), the note „Alle, die du wählst, sind sofort in
  der Gruppe und können sie jederzeit verlassen.“, the action „Erstellen“ → the new chat. Each step's heading takes the focus; Back in step 2 is the
  sheet's left word („Zurück“); the keyboard rides as in every `UiSheet`.
- **Buddy-read entry** (g8 before the join, g6 after it, g9 the author's own call). Who sees what on the call's card (`FeedBookCall`), from `feed_book`'s
  `joined` and the post's group state (`group_chat`, `group_id`, `in_group`):

  | Viewer | Card | „Wer liest mit?“ sheet |
  |---|---|---|
  | Not joined (D15) | „Ich bin dabei“ only; **no chat button**, no word about a chat | the list and „Wer mitliest, kann dem Gruppenchat beitreten.“, no button |
  | Joined, not in the chat | „Du bist dabei“, and **under it** the full-width „Gruppenchat beitreten“ (`secondary`, chat icon; `feed.bookChat`) | the same button under the list |
  | Joined and in the chat | „Du bist dabei“ and „Zum Gruppenchat“ | „Zum Gruppenchat“ |
  | Took „Ich bin dabei“ back | as „not joined“: the chat button is gone at once (and she left the chat, after the confirm below) | as „not joined“ |
  | The author, no group yet | no join button (as today) and the quiet line „Noch niemand im Gruppenchat“ (chat icon, `inkFaint`) | the same line |
  | The author, a group exists | „Gruppenchat öffnen“ | „Gruppenchat öffnen“ |
  | Chat off (the switch or the „⋯“) | no chat button for anybody not in it; members keep „Zum Gruppenchat“ | the line „Zu diesem Aufruf gibt es keinen Gruppenchat.“ when none exists |

  The composer's „Wer liest mit?“ fields get a `UiSwitchRow` „Gruppenchat für alle, die mitlesen“ (on) with „Wer „Ich bin dabei“ tippt, kann danach
  dem Gruppenchat beitreten. Du bist Admin.“ Taking back „Ich bin dabei“ while in the chat asks first (`UiConfirm` „Doch nicht dabei?“ / „Du verlässt
  damit auch den Gruppenchat.“ / „Nicht mehr dabei“). The button is a second button, not a change of „Ich bin dabei“'s own (`aria-pressed` stays
  the join's), so VoiceOver reads two controls with two names.
- **Lesestand** (g7): the composer's chip, the sheet, the card in the bubble (above).
- **Accessibility:** `UiSheet` is the APG dialog (focus in, Escape and system Back close, focus returns); the picker is native checkboxes in a
  `fieldset` with a `legend`, not an ARIA multiselect listbox (VoiceOver announces those badly: WebKit bug 209076, Roselli 2022); every face that
  opens something names its person with a hidden span (web/AGENTS.md); the avatar stack is one `role="img"` with „Mira, Lena und 4 weitere“
  when it is not inside a named button; every long press keeps its tap alternative (`UiBubble`'s „Reagieren“; the report entry joins the bar);
  44 px targets; Reduce Motion as today. Errors (German): „Wähle mindestens zwei aus.“ · „Gib der Gruppe einen Namen mit höchstens 60 Zeichen.“ ·
  „Eine Gruppe hat höchstens 30 Mitglieder.“ · „Du kannst nur Mitglieder hinzufügen, mit denen du verbunden bist.“ · „Das dürfen nur Admins.“ ·
  „Diese Gruppe gibt es nicht mehr.“ · „Diese Gruppe ist voll.“ · „Tippe zuerst auf „Ich bin dabei“.“ · „Zu diesem Aufruf kommt gerade niemand neu in den Gruppenchat.“ · „Du bist nicht mehr in diesem Gruppenchat.“ ·
  „Du hast heute schon viele Gruppen erstellt. Versuch es morgen wieder.“
- **System lines:** „Mira hat die Gruppe erstellt.“ (by hand) / „Lena hat den Gruppenchat eröffnet.“ (a buddy read's first joiner) · „Mira hat Lena hinzugefügt.“ / „Mira hat dich hinzugefügt.“ · „Lena ist dazugekommen.“ ·
  „Lena hat die Gruppe verlassen.“ · „Mira hat Lena entfernt.“ · „Mira hat die Gruppe umbenannt.“ · „Mira hat das Gruppenbild geändert.“ · „Lena ist
  jetzt Admin.“ · „Der Aufruf im Feed wurde gelöscht. Die Gruppe bleibt.“

### What goes in the base (`@fabkho/ui`), what stays in Trappist

| Piece | Where | Why |
|---|---|---|
| `UiAvatarStack` (new): `faces: {initials, photo?, label}[]`, `max`, „+N“, `size`, `layout: 'row' \| 'pair'`, the ring from a CSS variable, `label`; a scoped slot `face` so an app draws its own avatar (Trappist's `MemberAvatar` with its face cache and the departed outline), `UiAvatar` by default | **base** | generic and already drawn twice: `FeedBookCall`'s overlapping faces here, `friends/AlsoAvatars.vue` in BetterReads; the UI-base plan lists „Avatar stack / seen by“ under „Built on top of the chat“ |
| `UiBubble` additive slot `face` (beside theirs on the last bubble of a run, its width reserved on the others) | **base** | runs keyed by sender with a face per run, the base plan's first item for groups; a wrapper in the app would break the bubble's swipe and the reaction bar's placement |
| `UiReactionBar` / `UiBubble` additive `actions: {id, label, icon}[]` + `action` emit | **base** | „Melden“ on a group message (and later „Löschen“) without a domain word in the base |
| Runs by sender, names over runs, `author` per message | base already (v0.6.1: `sameRun`, `sender`, `author`) | nothing to build |
| Member picker (filter + checkbox rows with faces) | Trappist `components/groups/GroupMemberPicker.vue`, portable by default | one consumer today; props only (`options`, `v-model`, labels), so it moves to the base by copying the file when BetterReads needs it |
| Photo crop | Trappist: `WizardCrop` + `useCrop` generalised to `components/media/PhotoCrop.vue` | already built, tested (`tests/crop.test.ts`), with a slider for zoom; a base candidate (`UiImageCrop`) only with a second consumer |
| Group info sheet, create sheet, system lines, the book card, buddy entry | Trappist | domain: connections, calls, books, German copy |
| The send queue | Trappist (decision 14) | unchanged |

**Portable for BetterReads' buddy reads (libellus#333, plan only):** that plan has a chat per section with spoiler gates, invites by link and a
nudge on a topic per read; the transport differs on purpose (it has no always-on member channel). What makes the pieces travel: the base parts
above take faces and words through props and `ui.text.chat.*` (new keys: `report`, `more` for „+N“), never a member, a connection or a book;
the bubble's `face` slot and the stack know nothing of who the faces are; the app's own parts follow „Portable by default“ (props in, emits out,
no store inside). Nothing is built for BetterReads now.

## Moderation and reports

- **In the group:** admins remove members; anybody leaves, mutes, blocks a member (from her member sheet; per pair, D6) and reports her
  from her member sheet (`report_member` as today; G8 lets that report carry the group's id: today `report_conversation_invalid` accepts only
  the two members' own 1:1 conversation).
- **A message** (D7): „Melden“ in the bar of a long press (and its tap alternative) → `SafetyReportSheet` with `target` `message`, title
  „Nachricht melden“, the same reasons, note and thank-you step (with the offer to block). `report_chat_message` stores `reported_id` = the sender,
  `conversation_id`, `message_id` (`on delete set null`), `item_kind = 'message'` and the excerpt (the words; „Foto“ / „GIF“ / „Sprachnachricht“; a book
  card as `feed_book_text` words it), shares the 5 per 24 h. **Only group messages** can be reported this way; a 1:1 report stays a report about
  the member.
- **Orga → Meldungen:** the row says „Nachricht in einer Gruppe“, the detail shows the excerpt and the group's name, with „Ausblenden“ (the message reads
  „Von der Orga ausgeblendet.“ for everybody, its author sees her words with that line, as in the Feed), „Erledigt“ and, as today, ban. The Orga
  never opens the group. `admin_log` records hide and unhide.
- **A group's name or picture** that breaks the rules: reported as a member report on the admin who set it (the note says what); the Orga can ban.
  A „Gruppe melden“ entry can come later if it is ever needed.

## Storage, egress and the Supabase plan

- **Group picture** (G9): a private bucket `chat-group-photos` (2 MB, JPEG/WebP), `{conversation}/photo-<ms>.jpg` and a 256 px face
  `{conversation}/photo-<ms>-256.jpg` cut on the phone (as avatars); select = active member, insert/delete = admin. The name is its version, so the
  service worker caches it for good: `storageCache.ts`' private rule (`MEDIA_URL`) gains the bucket, the signature stripped from the key. The list
  signs the faces of all its groups in one `createSignedUrls` call. Old pictures and those of deleted groups go through `chat_media_trash` (its
  `bucket` column) and `chat-media-sweep`. Public like `avatars` would be simpler, but a private circle's picture (often a photo of its members)
  should not be one URL away from the web.
- **Group photos are the cost driver.** A photo is downloaded once per member who looks at it: 32 photos a day in groups of 12 at ~300 KB is ~3.5 GB
  a month, against 5 GB of Free egress that 20–40 members already exceed (`web/AGENTS.md`). G3 measures, and photos sent into a group are prepared
  at 1280 px (instead of 1600) by `preparePhoto`'s parameters; if groups take off, Pro (250 GB egress, $25 a month) is the honest answer (a risk, not a
  question for now).

| Quota (2026-10-20) | Free (today) | Pro | Groups use (100 members, 8 active groups of 12, 40 messages a day each) |
|---|---|---|---|
| Realtime connections | 200 | 500 | unchanged: one per device |
| Realtime messages / month | 2 M | 5 M | ~0.12 M deliveries for messages, ~0.2 M with reactions and reads |
| Realtime messages / second | 100 | 500 | a message to 30 is 30 (above) |
| Edge Function calls / month | 500 k | 2 M | with one call per message: +10 k; per recipient it would be +80 k |
| Database | 500 MB | 8 GB | rows of a few hundred bytes: negligible |
| Egress | 5 GB | 250 GB | photos: the line above |

## Library research

| Need | Checked | Verdict |
|---|---|---|
| A group chat UI kit | vue-advanced-chat (rooms, users, system messages; original dormant, Vue 3 fork young), vue-beautiful-chat (last release 2019, no Vue 3), Stream Chat and CometChat (hosted backends, paid beyond a free tier), @chatscope (React only) | **skip**: we own the thread, bubble and composer (in the base, VoiceOver work included) on our own schema; a kit would mean re-wiring RLS-aware reads and a11y into somebody else's contract for no new capability |
| An avatar group / stack | Nuxt UI `UAvatarGroup` (negative margin + ring + „+N“), Reka `Avatar` (no group), shadcn-vue (no group), WhatsApp's collage of initials, Instagram's two diagonal faces | **copy the technique** into `UiAvatarStack` (a few lines of CSS; Nuxt UI is a component framework, outside the cap) |
| RLS for room membership | Supabase's RLS performance guide: `(select auth.uid())`, security-definer membership helpers | **use**: `group_member_active()` and the set-based readers; the repo's `20270410140000_rls_initplan_policies.sql` already follows it |
| Realtime for rooms | Supabase Broadcast from the database, private channels, `realtime.topic()` policies; the Slack-clone example (Postgres Changes, older) | **use the mechanism, not the room topic**: fan-out to `member:<id>` (§ Realtime) |
| Cropping the picture | vue-advanced-cropper (~20 KB gzip, slowed down, last release ~2 years ago), Cropper.js v2 (web components, maintained, MIT), vue-picture-cropper (wrapper of v1), react-easy-crop (technique) | **skip**: the app's own `useCrop` + `WizardCrop` (pan, pinch, wheel, a zoom slider as the non-gesture way, ≤ 1024 px JPEG) does it; Cropper.js v2 is the fallback if rotation is ever wanted |
| A multi-select member picker | APG listbox with `aria-multiselectable`, combobox with chips; VoiceOver reports (WebKit bug 209076, Headless UI #2817, Ariakit #3030), Roselli „Under-Engineered Multi-Selects“ | **native checkboxes in a fieldset** with a filter field; no library |
| Unread in groups | the per-member cursor on the membership row vs counters | **cursor** (`last_read_at`), counted with the `(conversation_id, created_at desc)` index; counters trade races for nothing at this size |
| Typed message payloads | jsonb + check vs columns vs a satellite table | **jsonb + an immutable check function** for the book card (reasons in its section) |
| Group semantics | WhatsApp (who may add me; history from joining; 8 h / 1 week / always; removed members keep the shell), Signal (history from joining), Telegram and Discord (history visible) | informed D2, D3, D8 and D12 |

Sources (read 2026-10-20): supabase.com/docs/guides/realtime/limits, …/realtime/pricing, …/realtime/authorization,
…/realtime/broadcast, supabase.com/features/realtime-broadcast-from-database, …/database/postgres/row-level-security-performance;
github.com/supabase/supabase `examples/slack-clone`; ui.nuxt.com (AvatarGroup), reka-ui.com (Avatar); github.com/advanced-chat/vue-advanced-chat,
npm `vue-beautiful-chat`, getstream.io/chat, cometchat.com/pricing; github.com/fengyuanchen/cropperjs (v2), github.com/advanced-cropper/vue-advanced-cropper,
github.com/ValentinH/react-easy-crop; bugs.webkit.org/show_bug.cgi?id=209076, adrianroselli.com/2022/05/under-engineered-multi-selects.html;
faq.whatsapp.com (groups privacy, leaving, removing, mute), Signal and Telegram help pages on group history. Trappist's own: `web/app/composables/useCrop.ts`,
`components/wizard/WizardCrop.vue`, `components/feed/FeedBookCall.vue`; BetterReads: `web/app/components/friends/AlsoAvatars.vue` (libellus origin/main).

## Work packages

In order; each is one PR (migration + pgTAP / data + store / UI / docs as separate commits), with `pnpm --dir web build`, the touched Vitest
files and the touched flows run locally. Effort = one worker incl. tests and docs. Tier: **hard** = Opus 5.5 (high), **normal** = the coordinator's
normal tier (Sonnet 5.5 at high), **simple** = Haiku 5.5. G0 runs beside G1–G2.

| # | Package | Tests | Effort | Tier |
|---|---|---|---|---|
| **G0** | **Base** (fabkho/ui): `UiAvatarStack` (row, pair, „+N“), `UiBubble` slot `face`, `UiReactionBar` `actions`; stories (states, both themes, axe, keyboard play), README changelog; a minor tag; Trappist bumps it and replaces `FeedBookCall`'s inline faces | the base's Vitest and Storybook tests; `tests/ui-base.test.ts` here | M, ~1.5 d | normal |
| **G1** | **Groups in the database, core**: kind `group`, `chat_groups`, `chat_group_members`, system-line columns and keys, `conversation_departed` fix, `group_member_active`, `conversation_writable`, `group_messages_readable`, `post_message` gate, `share_phone` refusal, `create_group`, `add_group_members`, `remove_group_member`, `leave_group`, `rename_group`, `set_group_admin`, `group_info`, `conversation_messages` / `conversation_message` / `conversation_reactions` for both kinds, reactions' policies, `mark_read` cursor, `chat-media` policies for group paths; `messages_push`, `messages_broadcast_new` and `message_reactions_broadcast` skip groups explicitly until G2/G5 (today a group's null members would reach `push_enqueue` as a null recipient) | pgTAP `chat_groups_test.sql`: create (shapes, friends only, 2–29, hidden refused, rate, idempotent), roles and last admin, add/remove/leave/rename, cap under concurrency, history window both ways, left and removed read nothing, the block matrix (messages, reactions, system lines, member list, quotes), banned member, reactions, media read/write, `mark_read`; `messages_test.sql`, `message_reactions_test.sql`, `chat_media_test.sql`, `message_reply_test.sql` stay green (1:1 untouched) | L, ~2.5 d | **hard** |
| **G2** | **Groups in the database, around it**: `inbox()` / `inbox_summary()` group rows, realtime fan-out (`message.new`, `message.reaction`, `message.read` to herself, `group.changed`), account deletion (promote, delete empty, cascade), ban promotes a stand-in admin, `export_my_data` (memberships, her messages and reactions in groups), measure a 30-member burst against the Realtime limit | pgTAP `chat_groups_inbox_test.sql` (rows, unread after the cursor, muted not in the dot, blocked senders not counted), `realtime_test.sql` (fan-out to active members only, not to blocked or left, `group.changed` to the removed), `account_deletion_test.sql`, `data_export_test.sql`, `host_and_ban_test.sql` plan counts | M, ~1.5 d | **hard** (G1's worker) |
| **G3** | **Web: data, store, list and the group chat**: `data/chat.ts` / `data/inbox.ts` types (`direct \| group`), `data/groups.ts`, realtime events, `stores/chat.ts` (info union, runs by sender, no `readKey` in groups), `stores/inbox.ts` rows; Friends rows (stack / cover / picture, „Mira: …“, muted), the group chat page (head, names, faces, system lines), group info sheet read-only (members, leave); `copy/groups.ts`; group photos at 1280 px; `rpc-load.spec.ts` before and after | Vitest: mappers, `messagePreview` for groups and system lines, `byLatestMessage` with groups, the store (send, receive, runs, unread, leave, `group.changed`), component tests (row, head, system line words for „Du“/„dich“/deleted) | L, ~2.5 d | normal |
| **G4** | **Hand-made groups**: „Neue Gruppe“ in Friends, the two-step sheet with `GroupMemberPicker`, info sheet management (rename, add, remove, admin), confirms; parity; **e2e**: one new `test()` in `e2e/chat.spec.ts` („Ida makes a group with Berit and Clara and writes; Berit sees it arrive live in her list and in the chat and answers; Ida sees Berit's name over it“): create and send in a group are the critical journey a Vitest test cannot guard across two browsers and the live channel | Vitest: picker (filter, count, minimum), create flow store, management actions; e2e above, run locally | M–L, ~2 d | normal |
| **G5** | **Push and mute**: kinds `group_message` / `group_added`, `notification_prefs.groups`, `get/set_notification_prefs`, `push_wanted` / `push_delivery` cases, the set-based group enqueue, statement-level dispatch with `{event_ids}` (function first), `payload.ts` copy, `set_group_mute` + the mute sheet, Einstellungen switch, the Friends dot without muted groups | pgTAP `chat_groups_push_test.sql` (each kind, the author's push on the first step-in only, mute until/always, switch, block, the sender, left members, one dispatch per statement); `push_test.sql` green; Vitest `push-payload.test.ts`, `push-delivery.test.ts` (both shapes), `notifications.test.ts`, the mute sheet | M, ~2 d | normal |
| **G6** | **Buddy-read entry**: `feed_book_posts.group_chat`, the composer switch and the post's „⋯“ (`set_book_chat`), `enter_book_chat` with the lazy, race-safe creation, the author's push, `leave_book_read` leaves the group, `call_gone` on delete, the card's and the sheet's states (the table in § UI), the leave confirm, `create_post` / `feed_book` carry `group_chat`, `group_id`, `in_group` | pgTAP `chat_groups_buddy_test.sql`: only a joiner (not before the join, not after taking it back) or the returning author steps in; the first step-in creates exactly one group with the author as admin, the line and the author's push; a second group for the same post is refused by the unique key and the function falls back to the existing one; a second tap is the same conversation; no group for a call nobody stepped into; switch off before (none made) and after (group stays writable, nobody new); removed stays out; hidden call refuses and unhiding lets in; post deleted keeps the group (`call_gone`, link null); author leaves → handover and she may step in again; banned author → stand-in admin; calls from before carry `group_chat = true`; history `all`; cap. Vitest `feed-book.test.ts` against the stack (enter, leave both, the switch, and two members stepping in at the same moment with `Promise.all`: one group, both in; pgTAP runs in one transaction and cannot race), and a **component test of `FeedBookCall`**: no „Gruppenchat beitreten“ before „Ich bin dabei“; the button after it; gone again when she takes „Ich bin dabei“ back; „Zum Gruppenchat“ once in; the author's „Noch niemand im Gruppenchat“ and „Gruppenchat öffnen“; nothing for anybody not in it when the chat is off | M, ~2 d | normal |
| **G7** | **The book card** (independent of groups for 1:1; may run beside G3–G6): `messages.book`, `message_book_valid`, `send_book`, `data/bookMoment.ts`, `components/book/*` props-only (Feed wrappers), the chip and the „Lesestand teilen“ sheet, the bubble body, previews, quotes, push copy, export | pgTAP `message_book_test.sql` (every shape per status, cover path, 1:1 and group, export, push kind); Vitest `book-moment.test.ts` (pure), `feed-book.test.ts` green, the store's job with a book, component tests of the three cards in the bubble | M–L, ~2.5 d | normal |
| **G8** | **Reports of a group message and the Orga** (D7): `report_chat_message`, `reports.message_id`, `item_kind` += `message`, `admin_reports` / `admin_report`, `admin_hide_message` / `admin_unhide_message`, `messages.hidden_at`, the bar's „Melden“, `SafetyReportSheet` target, Meldungen row and detail | pgTAP `reports_test.sql` (message target, excerpt, limit shared, only group messages, Orga hide/unhide logged, hidden line for others, author sees hers); Vitest safety store and Orga data | M, ~1.5 d | normal |
| **G9** | **Group picture**: bucket and policies, `set_group_photo`, upload (face 256), `PhotoCrop` from `WizardCrop`, `storageCache` rule, trash and sweep, rows and head and info | pgTAP `chat_group_photos_test.sql` (member reads, admin writes, others refused, trash); Vitest `storage-cache` rule, the upload path, `crop.test.ts` green | M, ~1.5 d | normal |
| **G10** | **Docs and words**: SPEC §4.4, §5, §9 (the decision), `docs/parity.md` (Friends, Gruppe, Gruppeninfo, Neue Gruppe, Buddy-Read entry, Lesestand, push table, Einstellungen, Meldungen), `docs/DESIGN.md` §6 (names over runs, faces, group faces), Datenschutz (groups: who sees what, the excerpt for the Orga, export, deletion), „Was ist neu“ — each package carries its own part; G10 is the final read-through | `docs` only | S, ~0.5 d | simple |

**Release order:** G0–G6 and G8 are the first release: buddy reads (the main purpose) and groups by hand share everything but their entry, and
G4 holds the one e2e journey; G6 may be built before G4. G7 can ship on its own any time (it works in 1:1 too). G9 last. ~20 worker days in all.

## Test plan (summary)

- **pgTAP** (`supabase/tests/`): `chat_groups_test.sql`, `chat_groups_inbox_test.sql`, `chat_groups_push_test.sql`, `chat_groups_buddy_test.sql`,
  `message_book_test.sql`, `chat_group_photos_test.sql`; extended `realtime_test.sql`, `reports_test.sql`, `account_deletion_test.sql`,
  `data_export_test.sql`, `push_test.sql`, `host_and_ban_test.sql`, `audit_advisors_test.sql` (new FKs indexed, every function's `search_path`).
  The 1:1 suites (`messages_test.sql`, `message_reactions_test.sql`, `message_reply_test.sql`, `chat_media_test.sql`, `chat_voice_test.sql`,
  `blocks_test.sql`) must stay green unchanged: they are the proof that 1:1 did not move.
- **Vitest**: data mappers and previews, the chat and inbox stores for groups, the picker, the create flow, mute, the book card (pure and components),
  push payload and delivery, the storage-cache rule.
- **e2e**: one new journey in the existing `chat.spec.ts` (G4: create a group, send in it, it arrives live). Nothing else: the buddy entry, mute,
  roles, blocks and the card are rules (pgTAP) or stores (Vitest). Never a CI flows run by hand.

## Risks

- **Touching the core of a working chat.** Mitigated by the shape check (groups are invisible to 1:1 paths), a single write gate, the 1:1 suites
  unchanged, and a hard-tier worker for G1–G2.
- **Database CPU** (forty members saturated the Free plan in r10): group reads are set-based and one call per screen; the picker reuses the inbox; the
  list stays one `inbox()` call; `rpc-load.spec.ts` before and after G3.
- **Realtime per-second limit** with large groups (above): measured in G2; the cap is the lever, Pro the fallback.
- **Egress** from photos in groups (above): smaller group photos, the service worker's cache, watch the dashboard after launch.
- **Edge Function quota** from group push: one call per message (G5) before groups go live.
- **Social risk**: an unwanted joiner in an „Alle“ call; mitigated by the author's switch, admin removal, per-pair blocks and the message report.
