# Chat list, open groups, and communities (plan)

Status: **owner decisions taken 2026-12-20; revised after the three-way review (DB/RLS, web, process) the same day.**
Status: owner decisions 2026-12-20; **O1 settled: placement B + m1c flat list (pill search, flat sections)**.
**Delivered:** M0a (#383), M0b (#382), O1, D1 (#381), D2 (#387), D3 (#389), D4 (#391), D5 (#394), F1 (#380), F2 (#390),
F3 (#388), F4 (#393), F5 (#392), F6a (#385), F6b (#395), C1 (#397), C2 (#398), C3 (#396), C4 (this docs PR). All
implementation tasks are merged on `main`; the plan is complete.
**Creation sheets (2026-12-20):** **Idea B · Aufklappbare Personensuche** is the chosen design for both „Neue Community“ and „Neue Gruppe“ (Papier only; sources and renders in `docs/plans/chat-list-and-communities/mock-create/`). Large serif name on a writing line, optional picture beside it, a collapsible member search with the selected tray always visible, direct-add semantics only; the community keeps its required description below the selection and both footer actions, the group is one single sheet with „Erstellen“.
**Deviations recorded:** (1) D3 originally omitted `visibility` from `inbox()` to keep the row contract; D5 added it to
the group branch so the public mark is drawn from one read (doc comment in `20270520120000_communities_read.sql`).
(2) `create_community` requires a description of 1–200 characters (`group_description_invalid`; optional in the
first draft, now required because a public preview needs it). (3) The non-member preview is the route
`/communities/[id]`; discovery is `/communities`. (4) C2/C3 are done: discovery/preview/member info/create sheet/public
marks and Orga community stats (`communities`, `communities_last_30_days`, `community_members`).
**Issue triage (read-only, no issue closed here):** #278 narrow to production alerting/usage dashboard (Sentry and
own-data Orga stats exist; production alerting/dashboard unverified); #152 narrow/close with scope note (chat layer
extracted to `@fabkho/chat`, not a shared SQL/adapter layer); #342 remains parked; #293 unrelated (Feed hidden-post menu).
Read with `groups.md` (G0–G12; D2, D3, D5, D6, D7, D13, D17,
D24), `SPEC.md` §4.4 and §9, `docs/parity.md` (Friends, Gruppe, Gruppeninfo, Neue Gruppe, entry from a call), `feed.md`
(„Wer liest mit?“), `web/AGENTS.md` (the chat layer, the request diet) and `docs/CI.md` (what CI runs and costs).

**Words.** A **group** is a private group chat of up to 30 members (by hand or from a Feed call). A **call group** is
the group a „Wer liest mit?“ book post creates: its author taps „Gruppenchat erstellen“, everyone who said
„Ich bin dabei“ is invited (D24), and it carries the call's first buddy read. A **buddy read** is a book and its
chapter threads inside a group. A **community** is a public group chat, open to every registered member; it never
has a book or a buddy read in v1.

## Decisions (owner, 2026-12-20)

- **L1 · Two sections in Friends.** „Gespräche“ (1:1 chats) and „Gruppen“ (private groups, call groups and buddy-read
  groups, and the communities she has joined, marked public) replace the one mixed list. Requests, invitations,
  „Vielleicht passt ihr zusammen“ and „Alle Mitglieder“ stay as they are.
- **L2 · One search input** above both sections, local over what the list already holds: every chat she has — 1:1
  chats, private groups, call/buddy-read groups, joined communities — by name/title (and last-line preview). No
  individual members, no unjoined communities: discovery has its own search (C4). **Hidden 1:1 chats are found by the
  search too** (L4).
- **L3 · Pin** per member, for 1:1 chats and groups/communities, unlimited: pinned rows first inside their section,
  then `byLatestMessage` (pinned rows keep that same latest-message order among themselves); a live message never
  reorders a pinned row below an unpinned one; a small pin mark on the row.
- **L4 · Delete a 1:1 chat = hide it for her only.** The connection and the conversation stay, the other side keeps
  her history. A hidden chat leaves her list and the tab dot; it still appears in her search, and it comes back as a
  normal row when a new message arrives (or when she opens it from the search or a notification, which clears the
  hide). A **group/community delete = leave it** (`leave_group`: system line for the others, handover of the last
  admin, the group goes when nobody is left).
- **L5 · Multi-select.** Press-and-hold on a chat/group row (about 450–500 ms, cancelled by movement; no context
  menu, no text selection) enters selection mode — the only entry, like WhatsApp (no visible „Auswählen“ button;
  owner 2026-12-20). Tap toggles; the header row keeps its place: left „n ausgewählt“, right the selection actions
  pin/unpin, trash, cancel. Pin: all selected pinned → unpin, else pin all. Delete/leave asks in one confirm sheet
  whose text adapts to a mixed selection. Selection applies to the two chat sections only. Entering a search query or
  changing a section leaves selection mode. Keyboard/screen-reader path to selection is solved in F6a without a
  visible toolbar button (e.g. a row menu action), not by bringing the button back.
- **G1 · Groups are open to every registered member.** `group_may_add` loses `feed_is_friend`: complete profile, not
  banned, not hidden, `visible_between` both ways (D6 blocks stay symmetric-silent), not herself (the callers filter
  self already). Applies to `create_group` and `add_group_members`. A hand-made private group still has her and at
  least 2 others (D13; a 2-member group makes no sense); at most 30 members. Existing rate limits stay (10 groups and
  60 added members per rolling 24 h). Direct add (no accept step), push „… hat dich hinzugefügt.“ as today.
- **G2 · Call groups keep the invitation flow** (D24: joiners are invited from the Feed call, join with one tap,
  later joiners the same, D17 closing). An admin may direct-add any registered member in any group, call groups
  included (G1) — the call's „Ich bin dabei“ path stays invitation-only.
- **C1 · Communities are public groups**, `chat_groups.visibility` (`private` default, `public`), not a parallel chat.
  Same messages, reactions, media, reports, mute, blocks (D6 pairwise), export, deletion. Message-level book cards
  („Lesestand teilen“) remain allowed; **buddy reads are refused in a community in the database**
  (`create_buddy_read`), not just hidden in the app.
- **C2 · Any complete member may create a community**: optionally with initial members (direct add, 0..199) or
  empty; she is the first admin. Title 1–60, optional description 1–200, optional picture (the group picture path).
  Rate limit: 3 communities per rolling 24 h per member; Orga admins (a boolean admin predicate, not
  `require_admin()` as a value) unlimited. Initial and later adds use the open `group_may_add`; the 60-member `add`
  budget does not count a community's initial members (3 × 199 bounds it); later `add_group_members` on a community
  does.
- **C3 · Anyone may join and leave** (`join_community`, `leave_group`): join rate limit 30 per rolling 24 h;
  `history = 'all'`; the hard cap is **200 members**; the last member leaving deletes the community as a group does
  today. Rejoin rules: active member → idempotent; `left_reason = 'left'` → reactivate the row; `left_reason =
  'removed'` → refused (an admin must re-add her, `add_group_members` reactivates it). Capacity and the membership
  write run under `group_lock(conversation)` (same lock as add/leave), never a bare count.
- **C4 · Discovery**: `communities()` — joined first, then all others, by recent activity; search in the discovery
  screen; a blocked community stays listed (pairwise D6 inside). Joined communities appear in the „Gruppen“ section
  with a public mark; their info sheet carries join/leave, description, members and admins (D5 rules reused). A
  non-member sees a **public preview** (title, description, picture, member count, joined) — not the roster, former
  members, thread or chat media.
- **C5 · Notifications off by default in a community**: `chat_group_members.notify` (true for private groups as
  today; **false on every community entry path** — `create_community`'s initial members, `join_community`, and
  `add_group_members` into a public group; a reactivated row gets false too). The community's settings sheet has the
  opt-in „Benachrichtigungen“. The per-chat mute (D12) stays. The gate applies only to **messages**
  (`push_wanted` `p_kind = 'group_message'` and the enqueue path); `group_added` / `group_invite` / `chapter_reply`
  keep their rules (invitees have no membership row; D24 must keep working). A one-time `group_added` push is still
  sent when someone is added to a community.
- **C6 · Moderation and legal**: D7 reused (a reported message as excerpt, Orga hide/unhide) — the Orga's report
  detail carries no group name and no new type label, as today; community counts in `admin_group_stats()` (new keys
  beside the existing four, not folded into `groups`); Datenschutz, SPEC, parity, „Was ist neu“ updated. The Orga's
  moderation cannot read a community; an Orga admin can of course join one as a member.
- **C7 · Placement B + flat list (owner, 2026-12-20).** Communities live behind the **top-right action in the Friends
  heading row** (next to „Neue Gruppe“), opening `/communities`; no 5th tab and no segment. The route gets the
  profile-completion gate and a Back target (the shared `ChatPage` Back goes to `/friends` today). Friends uses the
  **`m1c-flat-list`** style: heading row with Communities + Neue Gruppe, full-width **pill** search input, „Gespräche“
  and „Gruppen“ as **flat lists** — rows directly on the page background at the page's normal horizontal inset,
  **no card backgrounds and no dividers between rows**; the suggestions card stays as it is. The same flat list style
  applies to every state (search results, selection mode, confirm sheets) and to the other list screens mocked
  (communities discovery rows already flat); the mocks need no re-render for this, and selection/search interactions
  are unchanged. Mock sheets render **Papier only** from now on.
- **L8 · Migrations**: stay on the current append-only migrations + generated snapshot; issue #361 (declarative
  schemas/pg-delta) is deferred past this work. No applied migration is edited; never two workers in
  `supabase/migrations/` at once. Keep the wire error code `group_not_connected` (no breaking rename; new sentence in
  the app) and add new codes only for new refusals.

## What exists (build on it, do not rebuild)

| Piece | Today |
|---|---|
| Friends page | `pages/friends/index.vue`: requests, then § „Gespräche“ (one mixed list, `byLatestMessage`), suggestions, „Alle Mitglieder“; „Neue Gruppe“ in the heading; the whole content is inside the non-empty branch. |
| Inbox data/store | `data/inbox.ts` (`InboxDirect`, `InboxGroup`, `byLatestMessage`, previews), `stores/inbox.ts` (load, live events, optimistic accepts prepend), `inbox()` / `inbox_summary()` (each carries its own unread total — both need the hide rule). |
| Groups | `create_group`, `add_group_members`, `group_may_add` (currently `feed_is_friend` + `visible_between` both ways + not hidden), `leave_group`, `group_lock`, `group_stand_in`, `group_changed`, `group_system_line`, `chat_group_rate_log` (kinds `group`, `add`), `messages_system_key` CHECK allowlist, `member_topic`. |
| Chat layer | `@fabkho/chat` (queue, thread, chapters, veil, live channel) — read its README before touching chat logic; `data/chat.ts`/`stores/chat.ts` cache and `chat.leaveGroup()` (refuses when info was not loaded; cleans threads, reactions, buddy cache). |
| Group UI | `GroupNewSheet.vue`, `GroupMemberPicker.vue` (over `UiCheckList`, options from `pickableMembers(inbox.conversations)`), `ChatGroupInfo.vue` (always loads `group_info` + buddy list), `InboxGroupRow.vue`, `ChatGroupHead.vue`, `ChatSystemLine.vue`, `copy/groups.ts`, `data/groupErrors.ts`. |
| Call groups | `create_buddy_group`, `join_buddy_group`, `dismiss_buddy_group_invite`, `set_book_chat`, `create_buddy_read` (writes `buddy_reads`, FK to any `chat_groups`), `FeedBookCall` (`inviteState.ts`). |
| Push | `push_wanted` (one branch for `group_message`/`group_added`/`group_invite`; only `group_message` respects mute; switches `groups`, `buddy_replies`), `messages_push`, `push_enqueue_many`, `push_delivery` rechecks `push_wanted`, `chat_group_members_added_push`, `group_invite_enqueue`. |
| Realtime | `member:<id>` private topics; types in `data/realtime.ts`; `inbox.changed` is a **connection** event `{member_id, state}` consumed by the inbox and chat stores. `group.changed` broadcasts to active members only. |
| Orga / docs | `admin_group_stats()` (four keys; web mapper + `components/orga/GroupStats.vue` fixed to four), `admin_reports` (no group title/type), `export_my_data` (memberships under `groups`), Datenschutz at `web/app/content/legal/datenschutz.md`, „Was ist neu“ at `web/app/content/whats-new/<version>.md`. |
| Tests | pgTAP `chat_groups_*` (`chat_groups_test.sql` 294 plan, `chat_groups_buddy_test.sql` 135, `chat_groups_push_test.sql`, `chat_groups_inbox_test.sql`, `chat_group_photos_test.sql`), `push_test.sql` 60, `reports_test.sql` 87, `data_export_test.sql` 59, `account_deletion_test.sql` 78, `audit_advisors_test.sql` 4, `admin_group_stats_test.sql`, `buddy_reads_test.sql` 204; Vitest `groups-data`, `group-manage`, `group-manage-store`, `chat-groups`, `chat-store-groups`, `inbox-store-groups`, `inbox-sort`, `inbox-preload`, `realtime`, component tests; e2e `chat.spec.ts` (group journey, `inbox.newGroup`). |

## Database

Next migration timestamps after `20270515120000_index_advisor_extensions.sql`; each file opens with
`set lock_timeout = '3s';` when it touches a hot table (and `set statement_timeout = '60s';` when it builds an index or
backfills). Snapshot regenerated in the same work package (`cd web && pnpm schema:snapshot`). New tables and RPCs get
the explicit grant contract every chat object has: revoke all from `anon`/`authenticated`, execute granted to
`authenticated` only on the member RPCs, `search_path = public, pg_catalog`, SECURITY DEFINER; an FK index on every
new FK (the advisor test has a named list; adding to it does not change `plan(4)`).

### M-A · `chat_group_add_open` (G1)

- `group_may_add(p_member)`: `profile_is_complete` + not banned + not hidden + `visible_between` both ways; drop
  `feed_is_friend`. Self, nulls and duplicates stay filtered by the callers. Same policy for `create_group`,
  `add_group_members`; call-group flows (`create_buddy_group`, `join_buddy_group`, `set_book_chat`) are untouched.
- Keep the wire code `group_not_connected`; the app's sentence changes (no „… nur … verbunden bist“). Old clients
  speaking the code get a refusal sentence, never the connection sentence once the app ships.
- pgTAP `chat_groups_test.sql`: all three stranger refusals (lines ~233, ~504, ~524) flip — line 504 also changes the
  roles/system lines asserted at 514–515, line 524 invalidates „Emma is not in“ at 530–531; unfinished/hidden
  expectations (235–237, 506–508) keep the same code. Add blocked-both-ways, hidden, banned, self;
  `create_group`/`add_group_members` rate limits unchanged; `chat_groups_buddy_test.sql` green.
- New RPC `addable_members()` (SECURITY DEFINER, stable, granted to `authenticated` only): `id, name, avatar_path,
  updated_at` of every complete, non-hidden member she may see both ways, self excluded — the light list behind the
  group/community pickers (`map_members()` stays the map's own heavy read). pgTAP: visibility/block/hidden/banned,
  self excluded, unauth refused, grant check.
- Migration `20270516120000_chat_group_add_open.sql`; both `create_group` and `add_group_members` keep their
  signatures and 30-private cap; `addable_members()` lives here.

### M-B · `chat_list_state` (L3, L4, L5)

- Table `conversation_states`: `member_id uuid` → profiles on delete cascade, `conversation_id uuid` → conversations
  on delete cascade, `pinned_at timestamptz`, `hidden_at timestamptz`, PK (`member_id`, `conversation_id`), index on
  `conversation_id` (FK index), RLS on, no direct grants — reads through `inbox()`, writes through the RPCs.
- RPCs (gates: refuse `profile_hidden` caller; direct chat `conversation_party(conv)` — note this includes departed
  read-only chats, which is wanted; group/community `group_member_active(conv, uid)`):
  - `set_conversation_pin(p_conversation uuid, p_pinned boolean)` — idempotent upsert; pinning a hidden 1:1 leaves
    `hidden_at` alone.
  - `hide_conversation(p_conversation uuid)` — a 1:1 (`kind <> 'group'`) only; a group/community refuses
    (`group_leave_required`) because delete means leave.
  - `unhide_conversation(p_conversation uuid)`.
  - Each broadcasts a **new** own-topic event `conversation.state` `{conversation_id, pinned, hidden}` to
    `member:<id>`; do **not** overload `inbox.changed` (connection event `{member_id, state}`). Add it to
    `data/realtime.ts`, the inbox store (patch row + totals; a full reload only when a row is unknown) and
    `inbox_summary` handling.
- **Effective hide predicate (one rule, both RPCs and client):** a 1:1 row is hidden while
  `cs.hidden_at is not null and cv.last_message_at <= cs.hidden_at`. Any newer message (`last_message_at`, own or
  other's; it is the conversation's stored max) makes it visible again. While effectively hidden its `unread` is 0
  everywhere; when it returns, `unread` is the normal `messages.read_at is null` count (old + new unread; hiding does
  not touch receipts). The rule is applied in `inbox()`'s row, in `inbox().unread_total` (currently excludes only
  muted rows) and in `inbox_summary()` (its own unread/`unread_conversations`); the inbox store's live
  `message.new` patch clears `hidden` on a hidden row and reloads when it cannot reconstruct the count; `message.read`
  subtracts the same way. **Unhide on open**: the shared chat route/`chat.open` calls `unhide_conversation` for a
  hidden 1:1 (covers search, push deep link and cold start).
- `inbox()`: add `pinned` (both kinds) and `hidden` (direct; false for groups) — keep `last_hidden` (Orga moderation of
  the preview) separate; the group branch also gains `visibility` for the public mark. Order stays in SQL as today;
  pinned-first is applied client-side by a wrapper over `byLatestMessage` (pinned first, then the same comparator
  inside both groups).
- pgTAP `chat_list_state_test.sql`: own rows only; direct/group gates (including departed read-only; block does not
  retroactively refuse `conversation_party`); hidden caller refused; pin/unpin both kinds; hide only 1:1; hidden row
  still in `inbox()` with `hidden`; a new message un-hides; unhide clears; `inbox()` total and `inbox_summary()`
  suppress hidden unread; live-like sequence hide → message → read; account deletion/conversation deletion cascades;
  `group_leave_required`. Update `audit_advisors_test.sql`'s named FK-index/search-path/grant lists (plan stays 4);
  add the explicit grant assertions the chat suite uses (1149–1187).

### M-C · `communities` (C1–C6)

- `chat_groups`: `visibility text not null default 'private' check in ('private','public')`, `description text
  check (char_length(description) between 1 and 200)`; a public row has `source_post_id is null` and `book is null`
  (check), `history = 'all'` (check: public ⇒ history='all'). `chat_group_members`: `notify boolean not null
  default true`. `chat_group_rate_log` kind check += `community`, `join`.
- `group_cap(visibility)` helper: 30 private, 200 public. `add_group_members` and `join_community` both take
  `group_lock(conversation)` first, count active members, compare against the cap, then write — one concurrency rule.
- `create_community(p_title, p_description, p_members uuid[], p_client_id uuid)`: complete, not banned, not hidden
  actor; client-id lookup scoped to `visibility = 'public'` (the `(created_by, client_id)` unique key spans all
  `chat_groups`; a collision with a private group must not return it); rate kind `community` 3 per rolling 24 h
  unless the boolean Orga-admin predicate holds; 0..199 others, each passing open `group_may_add`; title/description/
  picture; creator admin, `history = 'all'`, `visibility = 'public'`; initial members inserted with `notify = false`
  and `last_read_at = clock_timestamp()`; **no `add` rate charge** for them; one existing system key `group_created`,
  `group_changed`; idempotent on retry.
- `join_community(p_conversation)`: signed in, complete, not banned, not hidden; public group; active member →
  idempotent no-op; `left_reason = 'removed'` → refused (`group_removed`, admin must re-add); `left_reason = 'left'`
  → reactivate row with `notify = false`, `last_read_at = clock_timestamp()`, `left_at/left_reason = null`; new row
  inserts the same; cap 200 under `group_lock`; rate kind `join` 1 per join, 30 per rolling 24 h; one existing
  `group_joined` system line (reuse the allowlisted key, word „Community“ by visibility below); `group_changed`.
  `leave_group` unchanged except wording (copy by visibility).
- **System lines:** reuse the existing `messages_system_key` keys (`group_created`, `group_joined`, `group_added`,
  `group_left`, …) — no new key (a new key would violate the CHECK and roll back the join). `copy/groups.ts`
  `systemLine` takes the group's visibility and words „Community“ instead of „Gruppe“ in the public sentences (thread
  and inbox preview, both call sites).
- **No buddy reads:** `create_buddy_read` (and any other buddy-read write: `create_buddy_read` is the entry; check
  `add_buddy_chapter`/`buddy_read_manage` following it) refuses a public group (`community_not_allowed`), including
  from old clients; `buddy_read(id)`/`group_info` return none; the app hides the creation action and skips the
  buddy-list read for a community (`ChatGroupInfo`).
- **Discovery:** `communities()` (signed in, complete, not banned; SECURITY DEFINER, stable): every public group →
  `conversation_id, title, description, photo_path, member_count (raw active count), created_at, last_message_at,
  joined (active member)`, joined first then `last_message_at desc`. No roster, no former members, no message text.
  Public preview `community_public(p_conversation)` (or fields inside `communities()`): the same fields for one
  community; **photos**: extend `group_photo_readable` so a signed-in complete non-banned member may sign a public
  community's picture (bucket stays private; discovery cards sign through the existing storage path). `group_info`
  keeps refusing non-members; for members it gains `visibility`, `description`, `notify` (and `ChatGroupInfo`/the
  typed mapper in `data/groups.ts` must carry them; `group_info` shape assertions in `chat_groups_test.sql`
  374–389 unchanged for the old keys).
- **Push:** `push_wanted` checks `chat_group_members.notify` **only** for `p_kind = 'group_message'` (active-member
  recipient; no row for invitees); `chapter_reply` stays on `buddy_replies` + mute; `group_added`/`group_invite`
  unchanged. `messages_push`/`push_enqueue_many` and the delivery recheck both go through `push_wanted`.
  `set_group_notify(p_conversation, p_notify boolean)`: self, any active member (admin of the group not required);
  writes her own `notify` row. Community settings sheet: „Benachrichtigungen“ switch; mute stays separate.
- **Moderation/reports/export/deletion/stats:** `report_chat_message` + `admin_reports`/`admin_report` unchanged
  (no group name, no new type label; tests at `reports_test.sql` 254–256 stay); `export_my_data` unchanged
  (memberships already listed under `groups`; `visibility`/`notify`/pin/hide are app settings, not exported);
  `profiles_before_delete`/account deletion/`leave_group` hand over admin and delete empty groups; `set_group_photo`
  works for a community admin; `admin_group_stats()` adds `communities`, `communities_last_30_days`,
  `community_members` beside the four existing keys (its test asserts exactly four → update it; web mapper +
  `components/orga/GroupStats.vue` in C3).
- **Realtime/fan-out:** the per-member loop stays; 200 is the cap for one inserted line. Note bulk add/join emits a
  system line + `group.changed` per event — D5 measures one 60-person add and one message burst on the local stack.
- pgTAP `communities_test.sql`: create (0 others, n others, 3/24 h, Orga bypass, idempotent, cross-kind client-id
  collision refused, title/description/cap, added members `notify = false`), join (open; inactive row reactivated;
  removed refused; blocked allowed pairwise; hidden/banned refused; cap 200 under concurrency; 30/24 h; idempotent),
  leave/last-leave deletes, system lines reuse keys and word by visibility, buddy-read refusal on a public group,
  notify default false + `set_group_notify` + no `group_message` push without opt-in + `group_added`/`group_invite`
  still push, discovery/ordering/joined + non-member preview + public photo sign, `group_info` new fields,
  admin stats keys, reports/export/deletion. Existing `chat_groups_test.sql`, `chat_groups_inbox_test.sql`,
  `chat_groups_push_test.sql`, `chat_groups_buddy_test.sql`, `chat_group_photos_test.sql`, `push_test.sql`,
  `reports_test.sql`, `data_export_test.sql`, `account_deletion_test.sql`, `admin_group_stats_test.sql`,
  `audit_advisors_test.sql`, `buddy_reads_test.sql` green.

## Web

Data/store first (contract frozen in this plan), then UI; ownership per file in the work-package table.

- **Data (`app/data/`)**:
  - `inbox.ts`: `InboxDirect`/`InboxGroup` gain `pinned: boolean`; `InboxDirect` gains `hidden: boolean`; group rows
    carry `visibility`. Pure `filterChats(list, query)` (case/accents folded, name/title + preview) and
    `searchInbox` including hidden 1:1s; `byPinnedLatest` wrapper over `byLatestMessage` (pinned first inside a
    section, same comparator within pinned and unpinned). Hidden directs stay in the data used to exclude existing
    contacts from suggestions.
  - `conversationState` calls in a new `data/chatList.ts` (or `data/groups.ts`): `setConversationPin`,
    `hideConversation`, `unhideConversation`; `translateChatError` gets the new codes and the reworded
    `group_not_connected`.
  - `data/groups.ts`: `createCommunity`, `joinCommunity`, `communities()`, `setGroupNotify`, `addableMembers` via a
    new light RPC `addable_members()` (id, name, avatar_path, updated_at; complete, visible, not self, not hidden) —
    do **not** reuse `map_members()` (map payload + weekends). `GroupInfo` mapper carries visibility/description/
    notify.
  - `data/groupManage.ts`: `pickableMembers` source changes to all addable members; cap parameterized (30 private,
    200 public; `roomLeft()` no longer hardcodes 30).
- **Stores (`app/stores/`)**:
  - `inbox.ts`: pin/unpin/hide/unhide optimistic; delete group = leave; multi-selection actions (per-row result,
    partial success: succeeded rows stay applied, failed rows restored from the live row and an error sentence, no
    rollback of succeeded ones); accept insertion goes through the pinned order; selection excluded for optimistic
    accept rows (`conversationId === ''`); on `conversation.state` patch the row (reload if unknown); on `message.new`
    clear `hidden` / count properly; hidden row excluded from the dot; `isEmpty` split so a member with only hidden
    chats still reaches search and „Neue Gruppe“.
  - `chat.ts`/leave helper: a shared leave path that cleans threads/reactions/buddy caches **without** requiring
    `group_info` to have been loaded (bulk leave from Friends); `chat.open` unhides a hidden 1:1.
  - `groupNew.ts`: picker options from `addableMembers` (loaded once when the sheet opens, loading/retry states);
    private min 2, community min 0; `ChatGroupInfo` add-members uses the same source and cap.
  - New `communities.ts` / `communityNew.ts` store: discovery list, join/leave, create sheet, errors/loading.
- **Friends page (`pages/friends/index.vue`)**: WhatsApp-like layout — heading row with „Friends“ left and the
  actions right (default: Communities link + „Neue Gruppe“; selection mode: „n ausgewählt“ left, pin/unpin, trash,
  cancel right); full-width **pill** search input under it (local, clears on tap, empty state „Nichts gefunden“;
  reachable even when all chats are hidden or there are none); no separate toolbar row; section headings „Gespräche“ and
  „Gruppen“ (with public mark on communities); **flat lists** (rows on the page background at the page inset, no
  card fills, no row dividers — m1c); pin mark on rows; no date kicker above the heading; long-press handler:
  selection mode makes the row one keyboard-operable toggle, suppresses the stretched link and the face button clicks
  (including the click after a recognized hold), cancels on pointer cancel/scroll, manages focus on entry/exit;
  confirm sheet for delete/leave with adapted text; hidden chats found by search and rendered normally (opening
  unhides).
- **Communities screens** (after O1): placement B — entry from the Friends heading action to `/communities` (route
  with the shell gate + Back target), no tab/segment; discovery list (joined first, others, search); create-community sheet
  (title, description, picture, optional initial members, „Leer starten“); community chat = existing group chat with
  the public mark in head/row; community info: public preview for non-members (title, description, picture, member
  count, Beitreten) and full info for members (members/admins, description, notifications toggle, mute, Verlassen);
  no buddy-read section/action in a community.
- **Copy** (`copy/groups.ts`, `copy/inbox.ts`, new `copy/communities.ts` if words differ): every German sentence,
  error sentence, search placeholder, selection bar, confirms, `systemLine` visibility words („Community“ vs
  „Gruppe“), settings switch note.
- **Orga stats web** (C3): `data/admin.ts` mapper + `components/orga/GroupStats.vue` + tests for the new stats keys.

## Docs

`SPEC.md` §4.4/§5/§9 (sections/search/pin/hide, groups list, communities, state table), `docs/parity.md` (Friends
sections, search, pin/delete, multi-select, Gruppe/Gruppeninfo, Community, discovery, creation, system lines, push
table, Einstellungen), `docs/DESIGN.md` (Friends heading/search/layout if documented),
`web/app/content/legal/datenschutz.md`
(communities public to members, opt-in push, Orga excerpt only, new state/notify in export note if needed),
`docs/plans/groups.md` (short pointer: D3 relaxed, D13 note, communities in this plan), „Was ist neu“ at
`web/app/content/whats-new/<version>.md`. Stale issues at kickoff: narrow #278 (Sentry + group counts exist;
production alerting/usage dashboard not verified), close/narrow #152 with the scope note (layer extracted, not the
shared SQL/adapter), keep #342 parked, leave #293 unrelated. Docs-only PRs (M0a, M0b, C4, R1) do not trigger CI `check`.

## Test plan

- **pgTAP**: new `chat_list_state_test.sql`, `communities_test.sql`; updates to `chat_groups_test.sql` (open add +
  three stranger cases + exact role/system lines), `chat_groups_buddy_test.sql`, `chat_groups_push_test.sql`
  (notify gate for messages, add/invite still push), `chat_groups_inbox_test.sql`, `chat_group_photos_test.sql`
  (public photo sign), `push_test.sql`, `reports_test.sql` (detail keys), `data_export_test.sql`,
  `account_deletion_test.sql`, `admin_group_stats_test.sql` (four keys → new keys), `audit_advisors_test.sql`
  (named FK-index/search-path/grant lists; `plan(4)` unchanged).
- **Vitest**: pure filter/pinned order/hidden search/selection/payload helper in plain Node; `inbox-sort`,
  `inbox-preload`, `realtime` (new `conversation.state` event), `inbox-store-groups` and new store tests against the
  stack (pin, hide, unhide on message/open, leave, optimistic rollback, partial multi actions, optimistic accept
  ordering); component tests (rows with pin mark, hidden search result, selection bar, long-press handler, confirm
  texts, picker over all members with cap, community row/discovery/create/info, public mark); update
  `group-manage.test.ts`, `group-manage-store.test.ts`, `groups-data.test.ts`, `chat-groups.test.ts`,
  `chat-store-groups.test.ts` for the old connections-only expectations; `web/scripts/rpc-load.spec.ts` before and
  after (its group scenario selects the first inbox row — fix after the section split). No full typecheck.
- **e2e**: the existing `web/e2e/chat.spec.ts` group journey stays green (`inbox.newGroup` testid kept). No new
  permanent flow unless a member-visible flow exists that Vitest/pgTAP cannot guard; the community create/join live
  journey is the only candidate and only if the owner asks — never dispatch CI `flows` by hand.

## Worker tasks, models, dependencies

Each **task** = one Orca worker, one worktree, one PR (fresh branch from `main` once its dependencies are merged; each
worker uses a private throwaway Supabase stack per the standing rules). The brief is short and names this plan's
section, the exact files and the acceptance tests — never "read the plan and do the feature".

**Orchestration.** The coordinator session drives the graph through Orca: one `orca_spawn` per task (worktree,
branch, model/tier, spec = brief) and one `worker_done` digest per task; follow-ups and fixes go to the existing branch
owner via `orca_dispatch` where practical (never `orca terminal send`). An Orca worker may spawn its own pi
sub-agents (`Agent`) when a job is read-heavy, parallelisable or context-protecting — e.g. sweeping call sites, running
the pgTAP suite while reading another file, or a narrow review — but the sub-agents never own a task, a worktree or a
PR: the worker verifies their diffs, runs the tests and reports back. Workers must not use sub-agents to bypass the
brief's file ownership, to edit migrations another task owns, or to hand off their report. The coordinator reviews each
PR/diff before merge; no worker merges a PR or pushes to `main`.

**Model rules (this machine's profile):**
- **Default: DeepSeek** (`deepseek/deepseek-flash`): tier `hard` (`:high`) for DB/RLS/state/schema and hard debugging;
  `normal` (`:high`) for multi-file web data/stores/UI; `simple` (`:low`) for docs/copy/small test updates.
- **Local qwen** (`llama.cpp/qwen3.8-27b`): mechanical errands and fix-ups only, one narrow deliverable ≤ ~15k
  tokens; check the busy slots first, never a feature PR.
- **Sol 6.2** (`openai/gpt-6.2-sol`, thinking medium) only for the mock sheets (**M0a, M0b**) and the optional
  read-only design check (**R1**). Low-context rule for every Sol task: brief ≤ 30 lines; it may read only
  `docs/design-sketches/_sketch.css`, `_tokens.css`, `web/scripts/design-sketches.mjs` and a grep/line-range of the
  named phone block in `groups.html` — never the whole plan or docs; one HTML sheet + one shots script; no app code,
  no test suite.
- Merge gate: own PR green `check` + review. Docs-only PRs (M0a, M0b, C4, R1) do not trigger `check`. Never dispatch
  CI `flows` by hand.
- **One migration owner at a time**: D1 → D2 → D3 → D4 → D5 are strictly sequential (each waits for the previous
  merge + snapshot); no other task writes `supabase/migrations/` or `supabase/schema-snapshot/`.
- Parallel tasks must not share files (the `Owns` column). Shared files (`copy/groups.ts`, `ChatGroupInfo.vue`,
  `data/groups.ts`) move only along the chain that owns them at that task.

| ID | Task | Depends | Model / tier | Owns / deliverable |
|---|---|---|---|---|
| **M0a** | Mock sheet 1 — Friends list: heading row (Friends left; Communities + Neue Gruppe right), full-width pill search, flat sections „Gespräche“/„Gruppen“ (m1c), pin mark, long-press selection + confirm sheets (done; PR #383) | — | **Sol 6.2** (medium, low context) | `docs/design-sketches/communities.html`, `communities-shots.mjs`; Papier only |
| **M0b** | Mock sheet 2 — community screens: discovery (joined first, others, search), non-member preview, member info (notifications toggle, mute, leave, members), community chat head/public mark, create-community sheet (description, initial members, „Leer starten“) | — | **Sol 6.2** (medium, low context) | `docs/design-sketches/communities-screens.html`, `communities-screens-shots.mjs`; Papier only |
| **O1** | Owner gate — **settled 2026-12-20: placement B + `m1c-flat-list`** (pill search, flat sections; mocks need no re-render) | M0a | owner | this plan's C7 line |
| **D1** | M-A: open `group_may_add`, `addable_members()`, migration `20270516120000`; update `chat_groups_test.sql` (3 stranger cases + side effects), `addable_members` cases, `audit_advisors_test.sql` named lists; snapshot | — | DeepSeek **hard** | `supabase/migrations/20270516120000…`, snapshot, pgTAP |
| **D2** | M-B part 1: `conversation_states` table + RLS/grants/FK index, `set_conversation_pin`/`hide_conversation`/`unhide_conversation`, `conversation.state` broadcast; migration `20270517120000`; new `chat_list_state_test.sql` (table/RPC/gates/cascade); snapshot | D1 | DeepSeek **hard** | `supabase/migrations/20270517120000…`, `chat_list_state_test.sql`, snapshot |
| **D3** | M-B part 2: rebuild `inbox()` / `inbox_summary()` (pinned, hidden, visibility, one hide predicate, both unread totals); migration `20270518120000`; extend `chat_list_state_test.sql` (inbox/summary/unhide-on-message); snapshot | D2 | DeepSeek **hard** | `supabase/migrations/20270518120000…`, `chat_list_state_test.sql`, snapshot |
| **D4** | M-C part 1: `visibility`/`description`/`notify` columns+checks, rate kinds, `group_cap`, `group_lock` cap rule, `create_community`, `join_community`, `set_group_notify`, system-line key reuse; migration `20270519120000`; new `communities_test.sql` (create/join/leave/notify); snapshot | D3 | DeepSeek **hard** | `supabase/migrations/20270519120000…`, `communities_test.sql` (core), snapshot |
| **D5** | M-C part 2: `communities()` + preview, public photo sign, `group_info` fields, `push_wanted` notify gate (`group_message` only), buddy-read refusal, `admin_group_stats` keys, leave/export/deletion; migration `20270520120000`; extend `communities_test.sql`, update `chat_groups_push_test`, `chat_group_photos_test`, `admin_group_stats_test`, `reports_test`, `account_deletion_test`, `data_export_test`, `audit_advisors_test`; burst measurement; snapshot | D4 | DeepSeek **hard** | `supabase/migrations/20270520120000…`, pgTAP updates, snapshot |
| **F1** | Pure inbox helpers: `filterChats`, `searchInbox` (incl. hidden), `byPinnedLatest`, selection reducer; plain-Node unit tests | — | DeepSeek normal | new `app/data/chatListPure.ts`, `web/tests/chat-list-pure.test.ts` |
| **F2** | Chat-list data/mappers: `data/inbox.ts` types (pinned/hidden/visibility), `data/chatList.ts` RPC wrappers, `data/realtime.ts` `conversation.state`, `data/groupErrors.ts` sentences; data-layer tests | D3 | DeepSeek normal | `app/data/inbox.ts`, new `app/data/chatList.ts`, `app/data/realtime.ts`, `app/data/groupErrors.ts`, data tests |
| **F3** | Picker over all members: `addableMembers` call + `data/groupManage.ts` pickable/cap (30/200), `stores/groupNew.ts` loading/retry, `GroupNewSheet`/`ChatGroupInfo` add-members picker; update `group-manage*` tests | D1 | DeepSeek normal | `app/data/groupManage.ts`, `app/stores/groupNew.ts`, picker parts of `data/groups.ts`, `GroupNewSheet.vue`, `GroupMemberPicker.vue`, `ChatGroupInfo.vue` (add picker only), tests |
| **F4** | Inbox store: pin/hide/unhide optimistic, multi actions + partial success, `conversation.state`/`message.new` live handling, totals/dot, `isEmpty` split, accept ordering; store tests | F2 | DeepSeek normal | `app/stores/inbox.ts` (+ tests) |
| **F5** | Chat store: shared leave path without info load (caches cleaned), `chat.open` unhide of a hidden 1:1; tests | F2 | DeepSeek normal | `app/stores/chat.ts` (leave/unhide), `app/data/chat.ts` (only if needed), tests |
| **F6a** | `useListSelection` long-press/keyboard toggle composable + its component tests (suppress link/face click, scroll/pointer cancel, focus) | F1 | DeepSeek normal | new selection composable + tests |
| **F6b** | Friends page: heading row (Friends + Communities link + Neue Gruppe; selection-mode actions), full-width search, sections, rows with pin mark + hidden search, no date kicker, confirm sheet, copy, `rpc-load.spec.ts` fix; component tests | F2, F3, F4, F5, F6a | DeepSeek normal | `pages/friends/index.vue`, `components/inbox/*`, selection components, `copy/groups.ts`, `copy/inbox.ts`, component tests, `scripts/rpc-load.spec.ts` |
| **C1** | Communities data/store: `data/communities.ts` (`createCommunity`, `joinCommunity`, `communities()`, preview, `setGroupNotify`), `GroupInfo` new fields, new stores; stack tests | D5, F2 | DeepSeek normal | new `data/communities.ts`, `data/groups.ts` (GroupInfo/types), new `stores/communities.ts` / `communityNew.ts`, tests |
| **C2** | Communities screens: discovery+search, preview/non-member info, member info (notifications toggle, mute, leave), community chat head/public mark, create sheet (description, initial members, „Leer starten“), placement B wiring (`/communities` route, shell gate + Back), flat list rows in discovery, system-line visibility words, copy; component tests | C1, F6b | DeepSeek normal | community components/pages, `ChatGroupInfo.vue`, shell/tab changes, `copy/groups.ts` words, `copy/communities.ts`, tests |
| **C3** | Orga stats web: `data/admin.ts` mapper + `components/orga/GroupStats.vue` for new keys, tests, `docs/parity.md` admin part | D5 | DeepSeek simple | `app/data/admin.ts`, `components/orga/GroupStats.vue`, tests, `docs/parity.md` part |
| **C4** | Docs/legal/what's-new: SPEC §4.4/§5/§9, DESIGN §5, Datenschutz, Was ist neu, `groups.md` pointer, parity remaining, issue triage (#278 narrow, #152 narrow/close, #342 parked) | D5, F6b, C2, C3 | DeepSeek simple | `SPEC.md`, `docs/DESIGN.md`, `web/app/content/legal/`, `web/app/content/whats-new/`, `docs/plans/groups.md`, `docs/parity.md` |
| **R1** | Optional design conformance review: screenshots vs M0 PNGs (Friends, discovery, community info/chat/create); read-only findings | F6b, C2 | **Sol 6.2** (medium, low context) | review note only |
| **fix** | Failures (red pgTAP/Vitest, flake, copy nits, drift) on the failing branch | as found | local qwen/simple DeepSeek | the failing task's branch |

**Waves (parallel where the column allows):**

0. **M0a · M0b · D1 · F1**
1. **D2 · F3 · F6a** (D2 after D1; F3 after D1; F6a after F1)
2. **D3** (after D2 — starts the web data chain)
3. **D4 · F2** (D4 after D3; F2 after D3)
4. **D5 · F4 · F5** (D5 after D4; F4/F5 after F2)
5. **F6b · C1** (F6b after F2/F3/F4/F5/F6a; C1 after D5/F2)
6. **C2 · C3** (C2 after C1/F6b; C3 after D5)
7. **C4 · R1** (after C2; R1 optional)

O1 is settled (placement B, m1c flat list, pill search) and no longer blocks anything. The critical path is
**D1 → D2 → D3 → D4 → D5 → C1 → C2 → C4**; the Friends chat-list web chain runs beside
the DB chain from wave 3. Fix-up workers are dispatched on the failing task's branch as needed.

## Risks

- **Realtime fan-out with communities** (cap 200, current per-member loop): one message line fans out ≤ 200
  `realtime.send` calls (steady state ~2.5 msgs/s at the Pro 500/s limit), plus per-event system lines and
  `group.changed` on joins/adds; a 60-person add emits many system lines + broadcasts and must be measured in D5.
  Monthly quota and DB insert cost rise with size. Mitigation: cap, measure; a per-community broadcast topic is the
  follow-up (not v1, choice A).
- **Push**: `notify` gates only `group_message`; invitees have no row (D24 intact); add/invite pushes stay on.
  Both enqueue and delivery check it.
- **Micro CPU**: `inbox()` gains joins for state and returns hidden rows; `communities()` is a list read; keep the
  request discipline (one call per screen, no per-keypress RPC; picker loads addable members once).
- **Hidden 1:1 semantics** (hidden while `last_message_at <= hidden_at`, searchable, returns on a new message,
  totals in both RPCs + the store, unhide on open): pinned in pgTAP + Vitest.
- **Long-press on iOS WebKit** (context menu, callout, scrolling, stretched-link click): row becomes a toggle in
  selection mode; component tests + a local WebKit check; no visible „Auswählen“ button — the keyboard/screen-reader
  path is a row-menu action in F6a.
- **Migration route**: append-only migrations, snapshot per DB PR; #361 deferred, revisit after.
- **Rollout order**: DB first; keep the `group_not_connected` wire code so older app bundles fail with a sentence,
  not a crash; new error codes only for new refusals; legal copy lands with the feature release.
- **Block/visibility rules** when adding arbitrary members to groups/communities: pairwise D6 inside, hidden/banned
  refused; non-member discovery shows metadata/count only, never the roster.

## Out of scope / follow-ups

- Unlimited/large communities (per-community broadcast topic + push architecture) — if needed after measuring.
- Invite links/QR codes for groups or communities; link/join requests.
- Buddy reads inside communities; community deletion by admins; community descriptions beyond 200 chars/pinned
  announcements.
- Fix-ups the groups plan still lists (book-card chip order, generic radio sheet in the base, `UiConfirm` cancel
  label).
