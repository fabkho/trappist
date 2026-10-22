# Group chats and buddy reads: from a Feed call and by hand (plan)

Plan and mock only, no app code, no migrations. Mock: [`docs/design-sketches/groups.html`](../design-sketches/groups.html)
(renders: `cd web && node scripts/design-sketches.mjs groups`, one PNG per phone with
`node ../docs/design-sketches/groups-shots.mjs <out>`). Request: the owner, 2026-10-20. Read with SPEC.md §4.4 and §9,
[feed.md](feed.md) (the book posts, „Wer liest mit?“) and the base's README (`@fabkho/ui` v0.6.1). The UI-base plan that this
builds on is finished and removed from main (#310); its rules (the dependency cap, „Built on top of the chat“) are quoted from
`git show 390cb8a^:docs/ui-layer-plan.md`.

**Words used here.** A **group** (Gruppe) is a group chat of up to 30 members. A **buddy read** (Buddy-Read) is one book read together *inside*
a group: the book and a list of chapters, each chapter with its own comment thread; a group can hold several (the owner's model, 2026-10-22).
A **call** (Aufruf) is the Feed's book post „Wer liest mit?“; a group that comes from a call is a **call's group**.

SPEC.md §9 says **„No group chat. Deferred past v1 entirely … avoids the question of who owns a group.“** This plan answers that
question; the owner decided to replace it (D0).

## Decisions (owner, 2026-10-22 and 2026-10-23)

The owner answered „y“ to the fifteen questions of the first draft, each with its recommended answer, added two points (D15, D16) and
answered the author's closing (D17). After seeing the mocks (2026-10-23) he changed how a call becomes a group: D1, D15 and D16 are rewritten
below. *History of that change, in one line: the first drafts had the author allow a chat when posting and each joiner step in with „Gruppenchat
beitreten“, the group made lazily on the first step-in; the owner replaced both with the author creating the group herself.* The body of the
plan refers to the decisions as D0–D17.

- **D0 · Group chats replace SPEC §9 „No group chat“**, with the rules below (who runs a group, the size cap, moderation).
- **D1 · The author creates her call's group herself** (2026-10-23; § [From a call to a group](#from-a-call-to-a-group)): under her call and in „Wer
  liest mit?“ she sees „Noch kein Gruppenchat“ and, once somebody is dabei, „Gruppenchat erstellen“. The group is made with her as admin and the
  call's first buddy read; everybody who already said „Ich bin dabei“ is told by a push and a line in the app. No switch at posting any more.
- **D2 · History for someone who comes later:** **a call's group shows the whole history** (the read's room: everything said since the chat began
  stays visible to a later joiner, like a Telegram group or a Discord channel); **groups made by hand start at her joining** (WhatsApp, Signal).
  One column, `chat_groups.history`, set when the group is made.
- **D3 · Adding people by hand: direct add, only from her own connections, only by admins.** The added member gets a push („Mira hat dich zur
  Gruppe „Krimi-Runde“ hinzugefügt.“) and can leave at once. A setting „Wer darf mich zu Gruppen hinzufügen?“ only if members ask for it.
- **D4 · At most 30 members** (her included), checked in the database. It also bounds the live fan-out and the push cost.
- **D5 · Two roles, `admin` and `member`.** The creator (the call's author for a call's group) is the first admin; an admin may make another member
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
- **D15 · A chat button only for a member who joined the read** (rewritten 2026-10-23): once a group exists, „Zum Gruppenchat“ stands under „Du bist
  dabei“ (or „Gruppenchat beitreten“ for one who left the chat but still reads along); never before „Ich bin dabei“, never for a member who has
  not joined, and gone again when she takes „Ich bin dabei“ back (§ UI, G6's tests).
- **D16 · When a call's group comes into being** (rewritten 2026-10-23): when the author taps „Gruppenchat erstellen“, which she can only once at
  least one member is dabei (§ [When the group is created](#when-the-group-is-created)). No group for a call nobody joins.
- **D17 · The author may close her call's chat later**, from her post's „⋯“ („Keine neuen Mitglieder im Gruppenchat“, and back with „Gruppenchat für
  Mitlesende öffnen“). Closing means **nobody new comes in from the call (a later „Ich bin dabei“ joins only the read), the group itself stays writable** (not
  read-only, not archived), because it is its members' conversation by then and a read-only chat in the middle of a book would punish the readers
  for the author's choice; the author can leave it, and a problem inside it is reported (D7) (§ When the group is created).

## Open questions

New points only; D0–D17 above are decided. Recommended answer first; the plan is written to the recommendations. 1–6 are the buddy reads';
7 is new with the owner's change of 2026-10-23.

1. **Where a buddy read's chapters come from** (§ [Where the chapters come from](#where-the-chapters-come-from)). Recommended: **she types how
   many** („Wie viele Kapitel hat das Buch?“ → „Kapitel 1“ … „Kapitel 22“, each renamable), with **„Nach Seiten“** as the other way (a page count,
   about 50 pages a part). No Open Library lookup: BetterReads' probes (libellus#333) found no chapter list for any German novel in copyright.
2. **The spoiler marker, and whether the others see it** (§ [Spoilers](#spoilers-one-marker-chapters-veiled-ahead-of-it)). Recommended: one marker
   per buddy read, „Bis Kapitel n gelesen“; threads of later chapters are veiled until she gets there (or opens one anyway); **the group's members see
   it as her face on the chapter she has read through** („Lena ist bei Kapitel 7“), never a page, and setting it is optional.
3. **What a chapter comment can be.** Recommended: **text, replies, the six reactions, GIFs, the „Stelle“ card and a „Spoiler“ mark; no photos,
   no voice** (§ [What a comment can be](#chapter-threads-what-a-comment-can-be)).
4. **Who starts and runs buddy reads.** Recommended: **any member starts one** (at most three active per group); admins edit the chapters, finish
   and archive; while a buddy read has no chapters yet, any member may divide it once.
5. **Push and unread for chapter comments.** Recommended: **a push only when somebody answers her comment** (switch „Antworten in Buddy-Reads“, on;
   the group's mute silences it too); no push per comment, and chapter comments count neither in Friends' list nor on the tab, only inside the group
   (the buddy-read pill and the chapter list). A weekly digest only if members miss it.
6. **Chapter threads and D2's history window.** Recommended: **every member of the group reads every chapter thread in full**, also in a group made
   by hand: a chapter thread is the read's shared margin, not the private chat whose window D2 sets.
7. **When the author creates the group: are the members who said „Ich bin dabei“ added, or invited?** Recommended: **added**, and later joiners
   too (§ [Added, not invited](#added-not-invited)). „Ich bin dabei“ was already her yes to reading this book together; the notification says she is
   in and that leaving is one tap in the group info; a member with a block either way with the author is never added (D6); a member an admin
   removed is not added again. Inviting would ask the same yes twice and leave the group half-empty for the members who never open the push.

The hosted project is on **Supabase Pro** (owner, 2026-10-22; README fix in #315), so the earlier question about moving to Pro is gone and
§ Storage, egress and the Supabase plan compares the groups' use with Pro's quotas.

## The recommendation in four sentences

Groups become a third kind of conversation in the existing chat (`conversations.kind = 'group'` with a membership table), so the send queue,
photos, GIFs, voice, replies, reactions, the private bucket, the sweep and the live channel are reused instead of rebuilt, and every
1:1 rule keeps working untouched. A call's group comes into being when its author taps „Gruppenchat erstellen“ (once somebody is dabei), together
with its first buddy read for the call's book; everybody who said „Ich bin dabei“ is in it and told by a push and a line in the app, later joiners
come in with their „Ich bin dabei“, and leaving is one tap; a group made by hand is created from „Neue Gruppe“ in Friends with her connections,
added directly. A buddy read is one book and its chapters inside a
group, each chapter a comment thread drawn by the chat's own components (its comments are group messages with a `chapter_id`), veiled ahead of her
one marker „Bis Kapitel n gelesen“ and otherwise tracking nothing. A book card (`messages.kind = 'book'`) shares her progress, a finished book or a
passage in any chat, drawn by the Feed's book pieces turned into props-only components.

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
| Storage and egress | `chat-media` private (2–3 MB, path `{conversation}/{sender}/{uuid}.ext`, readable by the conversation's parties, 15-minute signed URLs, cached by the service worker without the signature). Avatars public (`avatars`, a 256 px face). On 2026-10-14, still on the Free plan's 5 GB, 7.0 GB of cached egress showed for 20–40 members; the project is on Pro now (250 GB egress, 250 GB cached egress a month). | `20270112120000_chat_media.sql`, `web/app/utils/storageCache.ts`, `web/AGENTS.md` |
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

## From a call to a group

Today: a book post of status `buddy` („Wer liest mit?“), the button „Ich bin dabei“ (`join_book_read`, `feed_book_joins`), the sheet „Wer liest
mit?“ (`feed_book_joiners`) with the line „Ein Gruppenchat für alle, die mitlesen, kommt später.“ (`copy/feedBook.ts` `joiners.chatSoon`;
`docs/parity.md` „Not here yet“). A call is visible to „Alle“ (every member) or „Nur Freunde“ (the author's connections), so **joiners are not
necessarily connected with each other**; they already see each other in the joiners sheet (minus blocks, bans, hidden admins).

**The flow (D1, D16; the owner, 2026-10-23):**

1. Mira posts her call. Under it she sees „Noch kein Gruppenchat“; while nobody is dabei, with the line „Erstellen kannst du ihn, sobald jemand
   dabei ist.“ and no button.
2. Lena, Sofia and Greta tap „Ich bin dabei“. Mira's card now shows „Gruppenchat erstellen“ with „Lena, Sofia und Greta kommen hinein und
   bekommen Bescheid.“ (the same in „Wer liest mit?“).
3. Mira taps it and confirms (`UiConfirm` „Gruppenchat erstellen?“ / „Lena, Sofia und Greta kommen hinein und bekommen eine Nachricht. Wer später
   „Ich bin dabei“ sagt, kommt auch hinein.“ / „Erstellen“ / „Abbrechen“). The group is made: Mira as admin, the three as members, the call's first
   buddy read with the book.
4. Lena, Sofia and Greta get a push and find the group in their chat list (§ [The notification](#the-notification)); their call card says „Du bist
   dabei“ and „Zum Gruppenchat“.
5. Clara taps „Ich bin dabei“ a week later: she is in the group at once (the button's footnote said so), with „Clara ist dazugekommen.“ for the others.
6. Anybody leaves the chat with one tap (group info → „Gruppe verlassen“) and still reads along; taking back „Ich bin dabei“ leaves the chat too.

**Why the author and not a switch:** the owner's call (2026-10-23). It is also simpler: one decision by the person who started the read, taken
when she sees who is coming, instead of a switch at posting and a step-in per joiner. **The switch „Gruppenchat für alle, die mitlesen“ goes**: its
one remaining job, saying up front that there will be no chat, is done by not tapping „Gruppenchat erstellen“. D17's „⋯“ entry closes the door later.

**Before anybody is dabei: no button, a sentence.** A disabled button cannot say why it is disabled (VoiceOver reads „gedimmt“ and nothing else) and
invites taps; a chat with only the author would be the empty room D16 avoids. So the card says „Noch kein Gruppenchat“ and „Erstellen kannst du ihn,
sobald jemand dabei ist.“ until the first joiner comes; then the button appears.

### Added, not invited

The owner did not say whether the members who said „Ich bin dabei“ are put into the group or asked to step in (open question 7). The plan is written
to **added**:

| | **Added** (recommended) | Invited („Gruppenchat beitreten“, one tap each) |
|---|---|---|
| Consent | „Ich bin dabei“ was her yes to reading this book with these people; the chat is where that happens. The notification says why she is in and how to leave; leaving is one tap and leaves her in the read | asks the same yes a second time |
| The owner's words | „hey, this person created a group chat for your next read“: a notice that something is ready for her | an invitation to act |
| The group on day one | everybody who said yes is there; the first messages reach them all | the members who never open the push are missing; the author writes into a half-empty room |
| Late joiners | the same rule: „Ich bin dabei“ puts her in (the button's footnote says so before she taps) | „Gruppenchat beitreten“ after „Ich bin dabei“, as before |
| States on the card | three (not joined / in it / left it) | four (+ joined and not stepped in), and a count of who is in |
| Risk | an unwanted chat for somebody who only meant to show interest; she leaves with one tap, nobody is told more than D8's quiet line | a group that stays empty because the step-in is forgotten |

What is never added: a member with a **block either way with the author** (D6: she cannot see the post anyway; a block made after her join counts);
a member an admin **removed** from the group (she stays out, as before); a **banned** or **hidden** member; anybody beyond **30** (D4: the first 29 by
the time they joined; the others read along without the chat and see „Diese Gruppe ist voll.“). Two joiners with a block between them are both
added and do not see each other inside (D6). History is the whole chat (D2), so a late joiner reads what was said before her.

A member who **left the chat herself** but still reads along is not put back automatically: her card shows „Gruppenchat beitreten“, one tap back in.

### The notification

- **Push** (kind `group_added`, D3's, under the switch „Nachrichten in Gruppen“; one set-based insert and one function call for all of them, G5):
  title = the group's name (the book's title), body **„Mira hat einen Gruppenchat für euer nächstes Buch eröffnet. Du bist dabei.“** Where no title
  can stand above it (a phone that shows only one line, the Einstellungen preview): **„Mira hat einen Gruppenchat für euer nächstes Buch eröffnet:
  Effi Briest.“** Tap → the group chat.
- **In the app:** the group appears in Friends' list with its unread dot, its line „Mira hat den Gruppenchat eröffnet.“; the chat's first lines are the
  system line **„Mira hat einen Gruppenchat für euer nächstes Buch eröffnet: Effi Briest.“** (`call_group_created`) and, for her alone, a quiet note
  over the composer the first time she opens it: **„Du bist hier, weil du bei „Effi Briest“ mitliest. Verlassen kannst du die Gruppe jederzeit in der
  Gruppeninfo.“** with „Verstanden“ and „Gruppe verlassen“ (remembered per group on her device). The call's card says „Zum Gruppenchat“.
- **Later joiners** get no push (she just tapped „Ich bin dabei“ in the app); the card's footnote told her, the others see „Clara ist dazugekommen.“
- No push to the author for a join (unchanged since the book posts: feed.md); her card's button and count change live.

### When the group is created

**When the author taps „Gruppenchat erstellen“** (D16), and only once at least one member is dabei.

- **The call.** `create_buddy_group(post)` (the author only) runs in one transaction under an advisory lock on the post (`book_chat:<post>`, the way
  `post_message` serialises a conversation): it checks the post (hers, status `buddy`, not hidden by the Orga, at least one joiner she may see, else
  `call_needs_joiner`), inserts the conversation (`kind = 'group'`), `chat_groups` (`source_post_id` = the post, `history = 'all'`, title and `book`
  from the call, `created_by` = her), her as `admin`, every eligible joiner as `member` (§ Added, not invited) in the order they joined, the line
  `call_group_created`, the call's **first buddy read** (`buddy_reads.source_post_id` = the post, the book's title, author, cover and ISBN, no chapters
  yet; § [Buddy reads](#buddy-reads-one-book-and-its-chapters-inside-a-group)), and the pushes. **Idempotent:** a second tap (or a second device)
  returns the same conversation; `chat_groups.source_post_id unique` is the backstop behind the lock.
- **A join at the same moment.** `join_book_read` takes the same lock: a member who taps „Ich bin dabei“ while the group is being made is either
  among the joiners the creation adds, or added by her own join right after it; never both, never neither.
- **After it.** `join_book_read(post)` adds her to the group when one exists, is open (D17) and has room, and she was not removed (`group_joined`,
  „Clara ist dazugekommen.“); `leave_book_read(post)` also leaves the group (a `group_left` line, after the card's confirm); `leave_group` does not touch
  the call; `enter_book_chat(post)` brings back a member who left the chat but still reads along.
- **The author closes it later** (D17): her post's „⋯“ „Keine neuen Mitglieder im Gruppenchat“ (`set_book_chat(post, false)`, the author only, the line
  under it „Wer schon drin ist, schreibt weiter.“) sets `chat_groups.entry_closed`: a later „Ich bin dabei“ joins only the read, and her card shows
  „Der Gruppenchat nimmt gerade niemanden neu auf.“; `enter_book_chat` refuses (`book_chat_closed`). A group that exists **stays as it is**, not
  archived and not read-only. „Gruppenchat für Mitlesende öffnen“ in the same „⋯“ opens it again. A system line tells the members either way („Mira hat
  den Gruppenchat für neue Mitlesende geschlossen.“ / „… wieder geöffnet.“).
- **The post deleted** (by her, by the Orga, or with her account): `source_post_id` → null (`on delete set null`) and the line `call_gone` („Der
  Aufruf im Feed wurde gelöscht. Die Gruppe bleibt.“). The group stays writable with its whole history; nobody new comes in through the call;
  admins may add their own connections as in a group made by hand (D3).
- **The post hidden by the Orga:** the link stays, but „Zum Aufruf“ shows only to a member who may read the post (`group_info`), and nobody comes in
  while it is hidden (`join_book_read` and `enter_book_chat` ask `feed_post_visible`); before the group exists, `create_buddy_group` refuses. The group
  goes on; the Orga does not reach into chats, a message that is the problem is reported (D7). Unhiding opens the door again.
- **The author leaves, is banned or deletes her account:** the longest member becomes admin (D5). After leaving she is still the call's author and
  may come back with „Gruppenchat beitreten“ on her card. Banned: everything of hers vanishes as everywhere, her post with it, so nobody new comes in
  until an unban. Account deleted: her post goes with her (as above), `created_by` becomes null.
- **Calls from before the release** have no group; their authors see „Gruppenchat erstellen“ once somebody is dabei. Their joiners were told
  „Ein Gruppenchat für alle, die mitlesen, kommt später.“, so being added keeps that promise; the notification says how to leave.

**Against making it by itself:** the earlier drafts made the group on the first joiner's step-in (no empty groups, no author needed). The owner
prefers the author's decision, and it costs little: one tap for her, none for the joiners.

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
  entry_closed    boolean not null default false,   -- D17: a later „Ich bin dabei“ joins only the read
  client_id       uuid,
  created_at      timestamptz not null default now(),
  unique (created_by, client_id)
);

create table public.chat_group_members (
  conversation_id uuid not null references public.chat_groups on delete cascade,
  member_id       uuid not null references public.profiles on delete cascade,
  role            text not null default 'member' check (role in ('admin', 'member')),
  added_by        uuid references public.profiles on delete set null,          -- null: she came in with her „Ich bin dabei“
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
- **System lines** (`kind = 'system'`, `sender_id` null as today, `body` a key): `group_created` (actor: who made it, by hand), `call_group_created` (actor: the call's author), `group_added` (actor adds subject),
  `group_joined` (subject came in from the call), `group_left`, `group_removed`, `group_renamed`, `group_photo`, `group_admin` (subject is admin now),
  `call_gone`, `call_chat_closed` / `call_chat_opened` (D17). The app words them from the ids, „Du“/„dich“ for herself, „Gelöschtes Mitglied“ for a null.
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
| `create_buddy_group(p_post)` | G6 | the author only, once somebody is dabei (`call_needs_joiner`); creates the group, adds the joiners (§ Added, not invited), the first buddy read and the pushes in one transaction; idempotent; returns the conversation |
| `join_book_read(p_post)` (changed), `leave_book_read(p_post)` (changed), `enter_book_chat(p_post)`, `set_book_chat(p_post, p_open)` | G6 | joining the read also joins an open group; leaving it leaves the group; back in after leaving the chat; D17's closing (`chat_groups.entry_closed`); `feed_book` / `feed_post` also answer `group_id` (when one exists), `in_group` and `group_open` for the card |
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
| A block inside the group | the same payload reaches everybody: either it leaks to the device of the one who blocked, or it carries no content and every listener reads the message again through the RPC (n reads per message: database CPU is the scarcest thing this project has, § Risks) | the trigger skips that pair |

New and changed events: `message.new` (a chapter comment carries its `chapter_id`) and `message.reaction` (fan-out as above), `buddy_read.changed`, `message.read` (group: only to her own other devices),
`group.changed {conversation_id}` (members, name, picture, roles; to every active member and to one who was just removed: her list drops the
row). Limits on Pro, the project's plan (supabase.com/docs/guides/realtime/limits and /pricing, read 2026-10-22): 500 concurrent peak
connections (then $10 per 1,000), 500 messages a second, 5 M messages a month (then $2.50 per million), 3 MB a payload, 100 channels per
connection. Connections do not change (one per device). A message in a group of 30 is up to 30 deliveries in one second, so the per-second
limit is reached only by some 16 messages in the same second in the largest group: not a real risk for a reading circle. G2 still sends
one such burst on the local stack, and the cap (D4) stays the lever. Revisit a topic per group only if groups grow past ~50 or need typing
indicators.

## Push and mute

- **New kinds** (`push_events.kind`): `group_message` (to every active member but the sender: not muted, not blocked with the sender, switch
  `notification_prefs.groups` on) and `group_added` (to the member who was added: by an admin, or, for a call's group, every joiner the author's
  „Gruppenchat erstellen“ put in; same switch). Never the text: the title is the group's name (member-chosen words, not a message), the body names the sender and the kind.
- **Copy** (`functions/push/payload.ts`): title „Krimi-Runde“; „Mira hat geschrieben.“ · „Mira hat ein Foto geschickt.“ · „Mira hat ein GIF
  geschickt.“ · „Mira hat eine Sprachnachricht geschickt.“ · „Mira hat ihren Lesestand geteilt.“ · „Mira hat ein Buch beendet.“ · „Mira hat eine
  Stelle geteilt.“ (the last three in 1:1 too, with the title „Neue Nachricht“); added: title „Neue Gruppe“, „Mira hat dich zur Gruppe
  „Krimi-Runde“ hinzugefügt.“ / to a call's joiners, title „Effi Briest“, „Mira hat einen Gruppenchat für euer nächstes Buch eröffnet. Du bist
  dabei.“ (without a title above it: „… eröffnet: Effi Briest.“; § The notification). Tag `chat:<conversation>`
  (the service worker's folding works as for 1:1), tap `/friends/<conversation>`.
- **Buddy reads** add one kind, `chapter_reply` (a push only when somebody answers her chapter comment; § Buddy reads, Unread and push).
- **Mute** per group on her membership row: „8 Stunden“, „1 Woche“, „Immer“, „Ton an“. A muted group shows its unread count in the list,
  sends no push and does not light the Friends dot (WhatsApp's way).
- **Einstellungen** → Benachrichtigungen → the chat group gains „Nachrichten in Gruppen“ (on), with the footnote „Einzelne Gruppen stellst du in
  der Gruppe stumm.“
- **One function call per message, not per recipient.** Today `push_events_dispatch` posts every row to the Edge Function on its own; a
  group message to 20 offline members would be 20 invocations. Pro includes 2 M a month (then $2 per million); the audit of 2026-10-14
  counted ~14 k a day (~0.4 M a month, before the batch covers), and per-recipient group pushes would add some 80 k: it would fit. The batch
  stays in G5 as discipline, not as a gate before launch: the group trigger inserts all its recipients in **one** statement, and the dispatch
  becomes a statement trigger (`referencing new table`) that posts `{event_ids: [...]}` once; the function takes both shapes (deploy it first,
  as for the batch covers). A 1:1 message stays one row, one call. If G5 runs long, the batch may move to a later package.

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
| Chapters | in a group with a buddy read of the same book the card may point at a chapter (`book.chapter_id`), § [Buddy reads](#buddy-reads-one-book-and-its-chapters-inside-a-group); „Wo stehen alle?“ is the buddy read's marker, not the card |

**What the Feed and the chat share:** the pure data (`data/feedBook.ts` → a framework-free `data/bookMoment.ts`: the type, `bookProgress`, `starsText`,
`pageNumber`, the draft and its problems, `bookPayload`; the Feed re-exports), the copy (`feedBook.status`, `card`, `quote`, `composer`), and the
components turned props-only (they take a `post` and call `useFeedStore` today): `BookReadingCard`, `BookQuotePanel` and `BookFields` in
`components/book/`, with `open-book` / `open-quote` emits; the Feed's `FeedBookReading`/`FeedBookQuote` become thin wrappers. `FeedBookCall`
(the call and the joiners) stays the Feed's.

## Buddy reads: one book and its chapters inside a group

The owner's model (2026-10-22). Members track their reading elsewhere (Goodreads, StoryGraph), so **nothing here tracks reading**: a buddy read is
a community feature for reading one book together. A group keeps its group chat for everything (the book, other books, anything else); a buddy read
adds the book and a thread per chapter.

| | |
|---|---|
| **Group** | its group chat, and 0…n buddy reads (one to many) |
| **Buddy read** | one book (as a Feed book post holds it: title, author, our cover, ISBN), a status (`active`, `finished`, `archived`), its chapters |
| **Chapter** | a position, a title, an optional page range; tapping it opens its comment thread |
| **Her marker** | „Bis Kapitel n gelesen“, one per buddy read: the one thing she records; it opens the threads up to n (§ Spoilers) |

- **From a call:** the author's „Gruppenchat erstellen“ creates the group and, in the same transaction, its first buddy read for the call's book,
  linked to the call (`source_post_id`) and without chapters yet (§ [When the group is created](#when-the-group-is-created)). Its first screen asks for
  them (§ Where the chapters come from).
- **By hand:** any member starts another from the group (the pill, or „Buddy-Reads“ in the group info → „Neuer Buddy-Read“: a book from the book
  search, then the chapters) — open question 4; at most **three active** per group. The group chat gets the line „Lena hat einen Buddy-Read
  gestartet: Emma.“
- **Status:** `active` (in the pill, threads open); `finished` (an admin's „Buddy-Read abschließen“: under „Abgeschlossen“, threads still writable,
  people talk after the last page); `archived` (an admin's „Archivieren“: read-only, under „Frühere Buddy-Reads“ in the group info). An admin may take
  either back. Who reads a buddy read is simply the group: no membership of its own.

### Data model

`messages`, `conversations` and `push_events` are hot tables: the migration opens with `set lock_timeout = '3s'; set statement_timeout = '60s';`.

```sql
create table public.buddy_reads (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.chat_groups on delete cascade,
  source_post_id  uuid unique references public.feed_book_posts (post_id) on delete set null,  -- the call it was made for
  book_title      text not null,       -- the book, a snapshot with feed_book_posts' checks (title 1–200, author ≤ 200,
  book_author     text,                --   cover '^books/[0-9a-f]{32}\.(jpg|png|webp)$', ISBN)
  book_cover      text,
  book_isbn       text,
  status          text not null default 'active' check (status in ('active', 'finished', 'archived')),
  chapters_from   text check (chapters_from in ('count', 'pages')),   -- null: not divided yet
  created_by      uuid references public.profiles on delete set null,
  client_id       uuid,
  created_at      timestamptz not null default now(),
  finished_at     timestamptz,
  archived_at     timestamptz,
  unique (created_by, client_id)
);
create index buddy_reads_conversation_idx on public.buddy_reads (conversation_id);

create table public.buddy_read_chapters (
  id            uuid primary key default gen_random_uuid(),
  buddy_read_id uuid not null references public.buddy_reads on delete cascade,
  position      smallint not null check (position between 1 and 101),
  kind          text not null default 'chapter' check (kind in ('chapter', 'end')),  -- 'end' = „Das ganze Buch“, always last
  title         text not null check (char_length(title) between 1 and 120),
  start_page    integer,
  end_page      integer,
  check ((start_page is null) = (end_page is null)),
  check (start_page is null or (start_page between 1 and 10000 and end_page between start_page and 10000)),
  unique (buddy_read_id, position)
);

create table public.buddy_read_marks (           -- her marker: the only thing she records
  buddy_read_id uuid not null references public.buddy_reads on delete cascade,
  member_id     uuid not null references public.profiles on delete cascade,
  read_through  smallint not null default 0,      -- the last chapter position she has read; 0 = not started
  updated_at    timestamptz not null default now(),
  primary key (buddy_read_id, member_id)
);

create table public.buddy_read_cursors (         -- unread per chapter
  chapter_id    uuid not null references public.buddy_read_chapters on delete cascade,
  member_id     uuid not null references public.profiles on delete cascade,
  last_read_at  timestamptz not null,
  primary key (chapter_id, member_id)
);

alter table public.messages
  add column chapter_id uuid references public.buddy_read_chapters on delete cascade,  -- a chapter comment; null = the group chat
  add column spoiler    boolean not null default false;                               -- veiled until tapped (chapter comments only)
create index messages_chapter_idx on public.messages (chapter_id, created_at desc) where chapter_id is not null;
-- messages_chapter_kinds: chapter_id is null, or kind = 'text', or a KLIPY GIF (media_url), or kind = 'book' with book->>'status' = 'quote'
-- spoiler only on chapter comments
```

- **Chapters:** at most 100 plus „Das ganze Buch“; positions without gaps. Renaming is free; a chapter with comments cannot be removed (its thread would
  vanish), an empty one can; the division can change only while no chapter has comments (then only renaming and adding at the end).
- **Who divides and edits:** while a buddy read has no chapters, **any member** may divide it once (a call's buddy read starts empty, and an author who
  never comes back must not stall it); after that the admins (D5).
- **A group from a call made before this package** gets its buddy read in the package's migration (from `chat_groups.source_post_id` and `book`).
- RLS: none of the four tables is readable directly; the functions below ask `group_member_active` and apply D6's block filter, set-based.
  D2's history window applies to the group chat only: every member reads every chapter thread in full (open question 6).

### Chapter comments are group messages with a `chapter_id`

| | **A · `messages.chapter_id`** (decided) | B · a conversation per chapter | C · a `chapter_comments` table, like `feed_comments` |
|---|---|---|---|
| Reuse | everything the group chat has: `post_message` (idempotency, rate, order), the save queue (the job gains `chapterId`), GIFs, replies, reactions, live fan-out, D6, D7 reports and the Orga's hide, deletion's anonymising, the export | same, but every chapter needs its own membership, cursor and mute rows or a delegation to the group's | none of the chat: its own send, read, reactions, report, hide, export, live event and push; no offline queue |
| Screen | `UiChatThread` + `UiBubble`, the chat members already know | same | a comment list (the Feed's, one reply level) |
| Cost | every group-chat read adds `chapter_id is null`; a nullable column and a partial index on a hot table | n conversations per buddy read in every query that lists conversations | a second message system to keep in step |

**A.** A chapter thread is a filtered view of the group's conversation: `conversation_messages(conversation, before, limit, after, p_chapter)` returns
the chapter's comments (or, with `p_chapter` null, the group chat without them); `mark_read(conversation, up_to, p_chapter)` moves
`buddy_read_cursors`; `inbox()`'s last line and unread count ignore chapter comments; `post_message` checks that the chapter belongs to a
buddy read of this conversation that is not archived and that the kind is allowed. The reply quote is the threading a comment section needs („Antwort
an Lena“); a reply stays inside its chapter (`message_reply_unavailable` otherwise). The Feed's comment list would have meant a second pipeline for one
screen.

### Where the chapters come from

Trappist has no ebooks and its books carry no chapter list. BetterReads' plan (libellus#333, part D) probed the sources with real calls:

| Source | For Trappist | Verdict |
|---|---|---|
| **A count** („Wie viele Kapitel hat das Buch?“ → „Kapitel 1“ … „Kapitel 22“), renamable | always works; whoever reads it has the book in hand | **the default** |
| **Page ranges** from a page count (about 50 pages a part, „Seite 1–50“) | works without chapters; the call's `page_count` (optional) prefills it | **the other way**, in the same sheet |
| A typed list of titles | precise, slow on a phone | by renaming after the count |
| Open Library `table_of_contents` | 0 of 5 probed ISBNs, nothing for German novels in copyright, a few English classics | skip |
| Google Books, Apple, Hardcover, DNB (scanned TOC PDFs) | no TOC field, or fiction rarely | skip |
| The list of an earlier buddy read of the same book on Trappist (by ISBN, else title and author) | free once a book was read together, grows with use (libellus' `book_chapters`) | **later**: one query, worth it once a book comes round twice |

Above 30 chapters the sheet offers „je 2“ / „je 3 Kapitel zusammen“ (libellus: 61 threads is too many for a handful of readers): rows „Kapitel 1–2“.
„Das ganze Buch“ is always added last: the thread for the end, open once she has read the last chapter.

### Spoilers: one marker, chapters veiled ahead of it

- **Her marker** „Bis Kapitel n gelesen“ (0 = not started): set in the sheet „Wie weit bist du?“ (radio rows of the chapters, „Noch nicht angefangen“
  first), or with „Kapitel 7 gelesen“ at the foot of a thread she opened ahead. Optional; nothing else is recorded: no page, no dates, no history.
- **Open:** the chapters up to her marker, and „Das ganze Buch“ once she has read the last one. **Veiled:** every other chapter. A veiled row shows
  its number only („Kapitel 9“: a renamed title can spoil, „Effis Tod“), its comment count and who is there, never a line of a comment.
- **Opening one anyway:** a tap asks first (`UiConfirm` „Kapitel 9 kann dir etwas verraten.“ / „Du bist bis Kapitel 6.“ / „Trotzdem öffnen“ / „Lieber
  nicht“); the choice is remembered on her device for that chapter, and her marker does not move.
- **Inside an open thread**, a comment marked „Spoiler“ (for one that reaches beyond its chapter) is veiled for everybody until tapped.
- **Who sees her marker** (open question 2): the group's members, as her face on the row of the chapter she has read through („Lena und Sofia sind
  hier“); D6's block filter applies. It is a chapter, never a page. The pace of the others is the point of reading together; a member who wants none of
  it leaves the marker unset and opens chapters with the confirm.
- **The veil is drawn by the app, not enforced by the database.** A spoiler among friends is a courtesy, not a secret: the database gives a chapter's
  comments to every member and the store veils them by her marker, one rule in one place, tested in Vitest (libellus#333 gates in SQL because its
  sections are long and every message carries an anchor). What must never show a comment's words outside its thread is fixed instead: the pill, the
  chapter list, Friends' list and push carry counts and names only.

### Chapter threads: what a comment can be

| Kind | In a chapter thread | Why |
|---|---|---|
| Text (1–2000) | yes | |
| Reply (the quote) | yes | the threading a comment section needs |
| The six reactions | yes | agreement without a message |
| GIF (KLIPY's address) | yes | no storage, no egress of ours |
| „Stelle“ (`book` card, status `quote`, the buddy read's book prefilled, a page) | yes | the natural thing to discuss a chapter with |
| „Spoiler“ mark | yes | the one courtesy the chapter gate cannot give |
| Photo | **no** | egress times the group, and a photographed page spoils more than words; the group chat has photos |
| Voice | **no** | a comment section is skimmed; a recording cannot be skimmed or veiled |
| „Lese gerade“ / „Gerade beendet“ cards | **no** | the marker is her progress; a finished book belongs in the group chat |

No editing or deleting in v1, as in the chat; the Orga hides (D7); a later „Löschen“ comes through `UiReactionBar` `actions`.

### Unread and push

- **Unread per chapter** (`buddy_read_cursors`): comments after her cursor, not hers, from members she may see. Counts show on the chapter's row (as
  „neu“ only on open chapters; a veiled row shows its total), on the pill in the group chat („4 neue Kommentare“ across her open chapters) and on the
  buddy read's row in the group info. **Not** in Friends' list, **not** on the tab dot.
- **Push** `chapter_reply`: to the writer of the comment that was answered (not herself, not a muted group, not blocked, switch
  `notification_prefs.buddy_replies` „Antworten in Buddy-Reads“, on). Title „Effi Briest · Kapitel 7“, „Lena hat dir geantwortet.“; tap → the thread at the
  reply. No push per comment, none for a new buddy read (its line in the group chat is an ordinary unread line), none for a moved marker.
- **Mute:** the group's mute (D12) also silences reply pushes; no mute per buddy read. A weekly digest („12 neue Kommentare in Effi Briest“) only if
  members miss it.
- **Live:** chapter comments fan out like group messages (`message.new` carries `chapter_id`, the store routes it); `buddy_read.changed {buddy_read_id}`
  when chapters, status or someone's marker change. A handful of small events a day per buddy read.

### The Feed and the book card

- **The call and its buddy read** point at each other: `buddy_reads.source_post_id`; the buddy read's head has „Zum Aufruf“ (when she may read the post);
  the „Wer liest mit?“ sheet gets a row „Buddy-Read: 22 Kapitel“ for members of the group. The call's card stays as D15 draws it. A deleted or hidden
  call treats the buddy read as it treats the group (§ When the group is created): the link becomes null, the buddy read goes on.
- **The book card points at a chapter:** a `book` message in the group chat may carry `chapter_id` in its payload (checked by `send_book`: a chapter of a
  buddy read of this group with the same book). The card then reads „Kapitel 7“ and a tap opens that thread, under the same veil: a card pointing past
  her marker says „Kapitel 9“ and opens through the confirm. Sharing a card never moves her marker.

### Screens (mock g10–g14)

- **The pill in the group chat** (g10): under the top bar, a glass pill „Buddy-Read · Effi Briest · bis Kapitel 6 · 4 neu“ (with several: „3
  Buddy-Reads“ → a sheet listing them, active first); a tap opens the buddy read. It needs an additive slot under `UiChatThread`'s top bar (below).
- **The buddy read** (g11, `/friends/<conversation>/lesen/<buddyRead>`): a pushed screen. The head (cover `md`, title in the serif, author, a mono
  line „Buddy-Read · 22 Kapitel · ab 1. November“, „Zum Aufruf“); „Dein Stand“ as a row („Bis Kapitel 6 gelesen“ → the marker sheet); the eyebrow
  „Kapitel“ over a `UiRowGroup`: the number in mono, the title, the faces of who is there (`UiAvatarStack`, `xs`), the count and a „neu“ dot, a chevron;
  veiled rows with an eye-off icon, the number only, the count, faint; „Das ganze Buch“ last. Without chapters: „Noch keine Kapitel.“ with „Kapitel
  einteilen“. The top bar's „⋯“ (admins): „Kapitel bearbeiten“, „Buddy-Read abschließen“, „Archivieren“ (each through `UiConfirm`: „Alle können
  weiter kommentieren.“ / „Danach nur noch lesbar, unter „Frühere Buddy-Reads“.“).
- **A chapter's thread** (g12, `/friends/<conversation>/lesen/<buddyRead>/<position>`): the group chat's page in chapter mode: `UiChatThread` with the
  head „Kapitel 7“, its title, the book small and „12 Kommentare“; names over runs and faces as in the group; `UiComposer` with `gifs`, without
  `photoAccept` and `voiceMaxMs`, and two chips: „Stelle“ and „Spoiler“ (a toggle, `aria-pressed`, for the next comment). A spoiler comment is
  `UiBubble` `veiled` („Spoiler · Zum Lesen antippen“, a button for VoiceOver; the words are not in the accessibility tree until revealed). A thread
  opened ahead of her marker ends with „Kapitel 7 gelesen“.
- **„Wie weit bist du?“** (g13): a `UiSheet` with native radio rows (APG radio group), „Noch nicht angefangen“ first, the current one checked,
  „Sichern“; the footnote „Die anderen sehen nur das Kapitel, nie die Seite.“
- **„Kapitel einteilen“** (g14): `UiSegmented` „Nach Kapiteln“ / „Nach Seiten“; „Wie viele Kapitel?“ (digits, 1–100) or „Seitenzahl“ and „Etwa 50 Seiten
  je Teil“; the preview rows below („Kapitel 1“ … „Kapitel 22“, „Das ganze Buch“); above 30 chapters „je 2 zusammen“ / „je 3 zusammen“; „Einteilen“.
  „Neuer Buddy-Read“ is the same sheet with the book search first.
- **Accessibility:** a veiled row is a button named „Kapitel 9, verborgen, 12 Kommentare“; the faces on a row are one image named „Lena und Sofia
  sind hier“; the confirm is `UiConfirm`; 44 px rows; every swipe and long press in the thread keeps the chat's tap alternatives.
- **Copy** (new, `app/copy/buddyRead.ts`): „Buddy-Read“, „Kapitel“, „Das ganze Buch“, „Dein Stand“, „Bis Kapitel {n} gelesen“, „Noch nicht angefangen“,
  „Wie weit bist du?“, „Kapitel {n} gelesen“, „Trotzdem öffnen“, „Lieber nicht“, „Kapitel einteilen“, „Nach Kapiteln“, „Nach Seiten“, „Wie viele Kapitel
  hat das Buch?“, „Neuer Buddy-Read“, „Abgeschlossen“, „Frühere Buddy-Reads“, „Spoiler · Zum Lesen antippen“, „Noch niemand hat etwas zu diesem Kapitel
  geschrieben.“; refusals „Höchstens drei Buddy-Reads gleichzeitig in einer Gruppe.“ · „Ein Kapitel mit Kommentaren lässt sich nicht entfernen.“ · „Dieser
  Buddy-Read ist archiviert.“ · „Fotos und Sprachnachrichten gehören in den Gruppenchat.“

### RPCs (buddy reads)

| Function | What |
|---|---|
| `create_buddy_read(p_conversation, p_book jsonb, p_client_id)` | an active member; at most three active; the book with feed_book_posts' checks; the line `buddy_read_started`; idempotent |
| `set_buddy_chapters(p_buddy_read, p_from, p_count, p_per, p_page_count)`, `rename_buddy_chapter(p_chapter, p_title)`, `add_buddy_chapter(p_buddy_read, p_title)`, `remove_buddy_chapter(p_chapter)` | the rules above (any member while empty, then admins) |
| `set_buddy_mark(p_buddy_read, p_read_through)` | her own row, 0…last chapter |
| `buddy_read(p_id)` | the screen: book, status, source post (if readable), chapters `[{id, position, kind, title, pages, count, unread}]`, marks `[{member, read_through}]` of members she may see, hers, `can_manage` |
| `group_buddy_reads(p_conversation)` | the pill and the group info: each read's book, status, her marker and the new count over her open chapters |
| `finish_buddy_read`, `archive_buddy_read`, `reopen_buddy_read` | admins |
| `conversation_messages`, `mark_read`, `send_message`, `send_media` (GIF only), `send_book` (`quote` only) | gain `p_chapter` (and `p_spoiler` for the sends); the group chat passes null |

### Moderation, deletion, export

As decided for groups: D6 per pair inside threads and on the faces; D7's report from the bar of a chapter comment (the excerpt names „Kapitel 7, Effi
Briest“), the Orga's hide; leaving the group loses its buddy reads; a deleted account's comments stay anonymised, her marks and cursors go; a group's
deletion takes its buddy reads with it. The export lists her comments (with their chapter and book) and her markers.

### What goes in the base for buddy reads

- **`UiChatThread`** additive slot `banner` (under the top bar, over the list, which makes room for it): the pill. Generic: any pinned line of a thread.
- **`UiBubble`** additive prop `veiled` (+ `ui.text.chat.veiled`): the spoiler veil the UI-base plan already listed under „Built on top of the chat“;
  BetterReads' hidden-ahead messages (libellus#333) are the same thing.
- **The chapter list, the marker sheet and the setup sheet** stay in Trappist (`components/buddyRead/`), props-only: a row takes `{number, title,
  count, unread, faces, veiled}` and emits `open`; BetterReads' sections (page or percent ranges) fit the same row shape, so the file can move later.
  Nothing is built for BetterReads now.

### pgTAP (`supabase/tests/buddy_reads_test.sql`)

`create_buddy_group` creates exactly one buddy read with the call's book and no chapters, and an old call's group gets one by the migration;
`create_buddy_read` by any active member, refused for a left, removed or banned member and above three active; the division by count, by pages, with
grouping, „Das ganze Buch“ last, any member while empty and only admins after, no removal of a chapter with comments, renaming free; markers: own row only,
range, visible to members but not across a block; `conversation_messages` with and without `p_chapter` (the group chat never shows chapter comments, a
thread never shows another's); the kinds a chapter accepts (photo and voice refused), `spoiler` only on chapter comments, a reply stays in its chapter;
archived refuses comments, finished does not; cursors and counts (blocked senders not counted); the inbox ignores chapter comments; the reply push to the
answered writer only, muted group, switch, block; D7 report and Orga hide on a chapter comment; deletion and export; D6 inside a thread. The 1:1 suites and
`chat_groups_test.sql` stay green.

## UI

Mock: `docs/design-sketches/groups.html` (phones g1–g15, both themes; g10–g14 are the buddy reads, g15 the author closing her call's chat). Copy goes into a new `app/copy/groups.ts`; test ids `inbox.*`, `chat.*`,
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
  the title in the serif, a mono line („Buddy-Read · 6 Mitglieder“ / „Gruppe · 4 Mitglieder“), for a call's group the book with „Zum Aufruf“, and under the top bar the buddy-read pill (§ Buddy reads). The
  top bar: back, the title once the head scrolled away, an info button („Gruppeninfo“). System lines centred and quiet as today. A member who
  left while it is open sees the composer's place say „Du bist nicht mehr in dieser Gruppe.“ (`UiChatThread notice`).
- **Group info** (g3, `UiSheet` „Gruppe“): the picture and title (admins: „Name ändern“, „Bild ändern“ rows, each a sheet with „Sichern“), a call's
  group's book (→ book sheet, „Zum Aufruf im Feed“), the section „Buddy-Reads“ (§ Buddy reads), „Stumm“ (value „Aus“ / „8 Std.“ / „bis Mo., 9:00“ / „Immer“; a sheet with four radio rows and the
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
- **Entry from a call** (g8 before the join, g6 after it, g9 the author before and after somebody is dabei, g16 her „Gruppenchat erstellen“ and the
  joiner's notification, g15 her „⋯“ with D17's closing). Who sees what on the call's card (`FeedBookCall`), from `feed_book`'s `joined` and the
  post's group state (`group_id` when one exists, `in_group`, `group_open`):

  | Viewer | Card | „Wer liest mit?“ sheet |
  |---|---|---|
  | Not joined, no group | „Ich bin dabei“ only; **no chat button** (D15) | the list and „Wenn Mira einen Gruppenchat eröffnet, kommen alle, die mitlesen, hinein.“ |
  | Not joined, a group exists and is open | „Ich bin dabei“ with the footnote „Damit kommst du auch in den Gruppenchat.“ | the same footnote under the list |
  | Joined, no group | „Du bist dabei“ only | „Noch kein Gruppenchat. Eröffnet Mira einen, bist du drin.“ |
  | Joined, in the group | „Du bist dabei“ and **under it** „Zum Gruppenchat“ (`secondary`, chat icon; `feed.bookChat`) | „Zum Gruppenchat“ |
  | Joined, left the chat herself | „Du bist dabei“ and „Gruppenchat beitreten“ (one tap back) | the same |
  | Joined, removed by an admin | „Du bist dabei“, no chat button | no chat button |
  | Joined after D17 closed it | „Du bist dabei“ and the quiet line „Der Gruppenchat nimmt gerade niemanden neu auf.“ | the same line |
  | Took „Ich bin dabei“ back | as „not joined“: the chat button is gone at once (and she left the chat, after the confirm below) | as „not joined“ |
  | The author, nobody dabei | „Noch kein Gruppenchat“ and „Erstellen kannst du ihn, sobald jemand dabei ist.“ (chat icon, `inkFaint`); **no button** | the same line |
  | The author, somebody dabei, no group | „Noch kein Gruppenchat“ and the button „Gruppenchat erstellen“ (`secondary`; `feed.bookChatCreate`) with „Lena, Sofia und Greta kommen hinein und bekommen Bescheid.“ (with more: „Lena, Sofia und 4 weitere …“) → the confirm (§ From a call to a group) | the same button and line |
  | The author, a group exists | „Gruppenchat öffnen“ | „Gruppenchat öffnen“ |
  | The author's „⋯“ on her call, a group exists | „Keine neuen Mitglieder im Gruppenchat“ (with „Wer schon drin ist, schreibt weiter.“) or, when closed, „Gruppenchat für Mitlesende öffnen“; next to „Bearbeiten“ and „Löschen“; never on anybody else's post (mock g15) | |

  No switch in the composer any more. Taking back „Ich bin dabei“ while in the chat asks first (`UiConfirm` „Doch nicht dabei?“ / „Du verlässt damit auch
  den Gruppenchat.“ / „Nicht mehr dabei“). The chat button is a second button, not a change of „Ich bin dabei“'s own (`aria-pressed` stays the
  join's), so VoiceOver reads two controls with two names; the footnote under „Ich bin dabei“ is its `aria-describedby`, so she hears that she comes
  into the chat before she taps.
- **Lesestand** (g7): the composer's chip, the sheet, the card in the bubble (above).
- **Accessibility:** `UiSheet` is the APG dialog (focus in, Escape and system Back close, focus returns); the picker is native checkboxes in a
  `fieldset` with a `legend`, not an ARIA multiselect listbox (VoiceOver announces those badly: WebKit bug 209076, Roselli 2022); every face that
  opens something names its person with a hidden span (web/AGENTS.md); the avatar stack is one `role="img"` with „Mira, Lena und 4 weitere“
  when it is not inside a named button; every long press keeps its tap alternative (`UiBubble`'s „Reagieren“; the report entry joins the bar);
  44 px targets; Reduce Motion as today. Errors (German): „Wähle mindestens zwei aus.“ · „Gib der Gruppe einen Namen mit höchstens 60 Zeichen.“ ·
  „Eine Gruppe hat höchstens 30 Mitglieder.“ · „Du kannst nur Mitglieder hinzufügen, mit denen du verbunden bist.“ · „Das dürfen nur Admins.“ ·
  „Diese Gruppe gibt es nicht mehr.“ · „Diese Gruppe ist voll.“ · „Tippe zuerst auf „Ich bin dabei“.“ · „Zu diesem Aufruf kommt gerade niemand neu in den Gruppenchat.“ · „Du bist nicht mehr in diesem Gruppenchat.“ ·
  „Du hast heute schon viele Gruppen erstellt. Versuch es morgen wieder.“
- **System lines:** „Mira hat die Gruppe erstellt.“ (by hand) / „Mira hat einen Gruppenchat für euer nächstes Buch eröffnet: Effi Briest.“ (a call's group, by its author) · „Mira hat Lena hinzugefügt.“ / „Mira hat dich hinzugefügt.“ · „Lena ist dazugekommen.“ ·
  „Lena hat die Gruppe verlassen.“ · „Mira hat Lena entfernt.“ · „Mira hat die Gruppe umbenannt.“ · „Mira hat das Gruppenbild geändert.“ · „Lena ist
  jetzt Admin.“ · „Der Aufruf im Feed wurde gelöscht. Die Gruppe bleibt.“ · „Mira hat den Gruppenchat für neue Mitlesende geschlossen.“ / „… wieder
  geöffnet.“

### What goes in the base (`@fabkho/ui`), what stays in Trappist

| Piece | Where | Why |
|---|---|---|
| `UiAvatarStack` (new): `faces: {initials, photo?, label}[]`, `max`, „+N“, `size`, `layout: 'row' \| 'pair'`, the ring from a CSS variable, `label`; a scoped slot `face` so an app draws its own avatar (Trappist's `MemberAvatar` with its face cache and the departed outline), `UiAvatar` by default | **base** | generic and already drawn twice: `FeedBookCall`'s overlapping faces here, `friends/AlsoAvatars.vue` in BetterReads; the UI-base plan lists „Avatar stack / seen by“ under „Built on top of the chat“ |
| `UiBubble` additive slot `face` (beside theirs on the last bubble of a run, its width reserved on the others) | **base** | runs keyed by sender with a face per run, the base plan's first item for groups; a wrapper in the app would break the bubble's swipe and the reaction bar's placement |
| `UiReactionBar` / `UiBubble` additive `actions: {id, label, icon}[]` + `action` emit | **base** | „Melden“ on a group message (and later „Löschen“) without a domain word in the base |
| Runs by sender, names over runs, `author` per message | base already (v0.6.1: `sameRun`, `sender`, `author`) | nothing to build |
| `UiChatThread` slot `banner`, `UiBubble` prop `veiled` | **base** (G0b) | the buddy-read pill and the spoiler veil, both generic (§ Buddy reads) |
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
- **Group photos are the largest cost, and it is small on Pro.** A photo is downloaded once per member who looks at it: 32 photos a day in groups of
  12 at ~300 KB is ~3.5 GB a month, about 1.4 % of Pro's 250 GB egress (the 7.0 GB of cached egress that broke the Free plan's 5 GB in October,
  `web/AGENTS.md`, is ~3 % of Pro's 250 GB cached egress). The discipline stays because it is cheap and makes phones faster: photos sent into a group
  are prepared at 1280 px (instead of 1600) by `preparePhoto`'s parameters, and the service worker's cache keys them by path. G3 reads the usage page
  once after launch.

**The groups' use against Pro's quotas** (supabase.com/pricing and /docs/guides/platform/compute-and-disk, read 2026-10-22; the estimate:
100 members, 8 active groups of 12, 40 messages a day each, a tenth of them photos):

| Quota | Pro includes (then) | Groups use | Share |
|---|---|---|---|
| Realtime peak connections | 500 (then $10 per 1,000) | unchanged: one per open device, ~100–150 at a busy moment | — |
| Realtime messages / month | 5 M (then $2.50 per million) | ~0.12 M deliveries for messages, ~0.2 M with reactions, reads and chapter events | ~4 % |
| Realtime messages / second | 500 | a message to 30 is 30 | ~6 % of one second, per message |
| Edge Function calls / month | 2 M (then $2 per million) | today ~0.4 M; groups +10 k with the batch, +80 k without | ~21–25 % in all |
| Disk (database) | 8 GB (then $0.125 per GB) | rows of a few hundred bytes: tens of MB a year | <1 % |
| Egress / cached egress | 250 GB / 250 GB (then $0.09 / $0.03 per GB) | photos ~3.5 GB a month, plus what the app already uses | ~1–3 % |
| File storage | 100 GB (then $0.0213 per GB) | ~1,000 group photos a month at ~300 KB ≈ 0.3 GB, kept until the group or the account goes | <1 % a month |
| Compute | Micro (shared CPU, 1 GB RAM, 60 direct connections, 200 pooler clients), paid by Pro's $10 compute credit | set-based reads; the busiest moments are the chat list and a burst of pushes | § Risks |

Spend caps are on by default on Pro: an exceeded quota then restricts the service instead of billing. None of the lines above comes near one; the
cap is the owner's setting either way.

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
normal tier (Sonnet 5.5 at high), **simple** = Haiku 5.5. G0 runs beside G1–G2, G0b beside G11. Buddy reads (G11, G12) come after the group core.

| # | Package | Tests | Effort | Tier |
|---|---|---|---|---|
| **G0** | **Base** (fabkho/ui): `UiAvatarStack` (row, pair, „+N“), `UiBubble` slot `face`, `UiReactionBar` `actions`; stories (states, both themes, axe, keyboard play), README changelog; a minor tag; Trappist bumps it and replaces `FeedBookCall`'s inline faces | the base's Vitest and Storybook tests; `tests/ui-base.test.ts` here | M, ~1.5 d | normal |
| **G1** | **Groups in the database, core**: kind `group`, `chat_groups`, `chat_group_members`, system-line columns and keys, `conversation_departed` fix, `group_member_active`, `conversation_writable`, `group_messages_readable`, `post_message` gate, `share_phone` refusal, `create_group`, `add_group_members`, `remove_group_member`, `leave_group`, `rename_group`, `set_group_admin`, `group_info`, `conversation_messages` / `conversation_message` / `conversation_reactions` for both kinds, reactions' policies, `mark_read` cursor, `chat-media` policies for group paths; `messages_push`, `messages_broadcast_new` and `message_reactions_broadcast` skip groups explicitly until G2/G5 (today a group's null members would reach `push_enqueue` as a null recipient) | pgTAP `chat_groups_test.sql`: create (shapes, friends only, 2–29, hidden refused, rate, idempotent), roles and last admin, add/remove/leave/rename, cap under concurrency, history window both ways, left and removed read nothing, the block matrix (messages, reactions, system lines, member list, quotes), banned member, reactions, media read/write, `mark_read`; `messages_test.sql`, `message_reactions_test.sql`, `chat_media_test.sql`, `message_reply_test.sql` stay green (1:1 untouched) | L, ~2.5 d | **hard** |
| **G2** | **Groups in the database, around it**: `inbox()` / `inbox_summary()` group rows, realtime fan-out (`message.new`, `message.reaction`, `message.read` to herself, `group.changed`), account deletion (promote, delete empty, cascade), ban promotes a stand-in admin, `export_my_data` (memberships, her messages and reactions in groups), measure a 30-member burst against the Realtime limit | pgTAP `chat_groups_inbox_test.sql` (rows, unread after the cursor, muted not in the dot, blocked senders not counted), `realtime_test.sql` (fan-out to active members only, not to blocked or left, `group.changed` to the removed), `account_deletion_test.sql`, `data_export_test.sql`, `host_and_ban_test.sql` plan counts | M, ~1.5 d | **hard** (G1's worker) |
| **G3** | **Web: data, store, list and the group chat**: `data/chat.ts` / `data/inbox.ts` types (`direct \| group`), `data/groups.ts`, realtime events, `stores/chat.ts` (info union, runs by sender, no `readKey` in groups), `stores/inbox.ts` rows; Friends rows (stack / cover / picture, „Mira: …“, muted), the group chat page (head, names, faces, system lines), group info sheet read-only (members, leave); `copy/groups.ts`; group photos at 1280 px; `rpc-load.spec.ts` before and after | Vitest: mappers, `messagePreview` for groups and system lines, `byLatestMessage` with groups, the store (send, receive, runs, unread, leave, `group.changed`), component tests (row, head, system line words for „Du“/„dich“/deleted) | L, ~2.5 d | normal |
| **G4** | **Hand-made groups**: „Neue Gruppe“ in Friends, the two-step sheet with `GroupMemberPicker`, info sheet management (rename, add, remove, admin), confirms; parity; **e2e**: one new `test()` in `e2e/chat.spec.ts` („Ida makes a group with Berit and Clara and writes; Berit sees it arrive live in her list and in the chat and answers; Ida sees Berit's name over it“): create and send in a group are the critical journey a Vitest test cannot guard across two browsers and the live channel | Vitest: picker (filter, count, minimum), create flow store, management actions; e2e above, run locally | M–L, ~2 d | normal |
| **G5** | **Push and mute**: kinds `group_message` / `group_added`, `notification_prefs.groups`, `get/set_notification_prefs`, `push_wanted` / `push_delivery` cases, the set-based group enqueue, statement-level dispatch with `{event_ids}` (function first), `payload.ts` copy, `set_group_mute` + the mute sheet, Einstellungen switch, the Friends dot without muted groups | pgTAP `chat_groups_push_test.sql` (each kind, one `group_added` per joiner when the author creates a call's group and none for a later joiner, mute until/always, switch, block, the sender, left members, one dispatch per statement); `push_test.sql` green; Vitest `push-payload.test.ts`, `push-delivery.test.ts` (both shapes), `notifications.test.ts`, the mute sheet | M, ~2 d | normal |
| **G6** | **Entry from a call**: `create_buddy_group` (the author, once somebody is dabei; joiners added in join order up to the cap, never across a block with the author, never a removed one; the first buddy read; the pushes in one statement), `join_book_read` / `leave_book_read` joining and leaving an open group, `enter_book_chat` (back in after leaving), `set_book_chat` and `chat_groups.entry_closed` (D17), `call_gone` on delete, the card's and the sheet's states (the table in § UI), the confirm before creating, the leave confirm, the first-open note in the chat, `feed_book` / `feed_post` carry `group_id`, `in_group`, `group_open`; the composer switch of the earlier drafts is not built | pgTAP `chat_groups_buddy_test.sql`: only the author creates, and only with a joiner she may see (`call_needs_joiner` before); it creates exactly one group with her as admin, every eligible joiner as member, the line `call_group_created`, the buddy read and one `group_added` push per added joiner (switch off: no push, still added); a joiner with a block either way with the author, a banned, hidden or removed one is not added; above 30 the first 29 by join time; a second call returns the same conversation, and a second group for the post is refused by the unique key; a hidden post refuses; no group for a call nobody joined; after it: „Ich bin dabei“ adds her (`group_joined`), taking it back leaves the group, leaving the group keeps the join, `enter_book_chat` brings her back, a removed member stays out; `set_book_chat` (D17) only by the author, closed: a later join joins only the read and `enter_book_chat` refuses `book_chat_closed`, members still send, reopening adds the next joiner; post deleted keeps the group (`call_gone`, link null); author leaves → handover and she may come back; banned author → stand-in admin; history `all`. Vitest `feed-book.test.ts` against the stack (create, join after, leave both, and a join at the same moment as the creation with `Promise.all`: she is in exactly once — pgTAP runs in one transaction and cannot race), and a **component test of `FeedBookCall`**: no chat button before „Ich bin dabei“; the footnote „Damit kommst du auch in den Gruppenchat.“ only when an open group exists; „Zum Gruppenchat“ after joining; gone again when she takes „Ich bin dabei“ back; „Gruppenchat beitreten“ after she left the chat; the author's line without a button while nobody is dabei, the button with the names once somebody is, „Gruppenchat öffnen“ after; the closed line; the „⋯“ entry for the author only | M–L, ~2.5 d | normal |
| **G7** | **The book card** (independent of groups for 1:1; may run beside G3–G6): `messages.book`, `message_book_valid`, `send_book`, `data/bookMoment.ts`, `components/book/*` props-only (Feed wrappers), the chip and the „Lesestand teilen“ sheet, the bubble body, previews, quotes, push copy, export | pgTAP `message_book_test.sql` (every shape per status, cover path, 1:1 and group, export, push kind); Vitest `book-moment.test.ts` (pure), `feed-book.test.ts` green, the store's job with a book, component tests of the three cards in the bubble | M–L, ~2.5 d | normal |
| **G8** | **Reports of a group message and the Orga** (D7): `report_chat_message`, `reports.message_id`, `item_kind` += `message`, `admin_reports` / `admin_report`, `admin_hide_message` / `admin_unhide_message`, `messages.hidden_at`, the bar's „Melden“, `SafetyReportSheet` target, Meldungen row and detail | pgTAP `reports_test.sql` (message target, excerpt, limit shared, only group messages, Orga hide/unhide logged, hidden line for others, author sees hers); Vitest safety store and Orga data | M, ~1.5 d | normal |
| **G9** | **Group picture**: bucket and policies, `set_group_photo`, upload (face 256), `PhotoCrop` from `WizardCrop`, `storageCache` rule, trash and sweep, rows and head and info | pgTAP `chat_group_photos_test.sql` (member reads, admin writes, others refused, trash); Vitest `storage-cache` rule, the upload path, `crop.test.ts` green | M, ~1.5 d | normal |
| **G0b** | **Base for buddy reads** (fabkho/ui): `UiChatThread` slot `banner` (the list makes room), `UiBubble` prop `veiled` + `ui.text.chat.veiled`; stories (states, both themes, axe, keyboard play for the veil); a minor tag | the base's Vitest and Storybook tests | S, ~1 d | normal |
| **G11** | **Buddy reads in the database**: `buddy_reads`, `buddy_read_chapters`, `buddy_read_marks`, `buddy_read_cursors`, `messages.chapter_id` / `spoiler` + `messages_chapter_kinds`; `post_message`, `conversation_messages`, `mark_read`, `send_*` gain `p_chapter` (+ `p_spoiler`); `inbox()` ignores chapter comments; the RPCs of § Buddy reads; `create_buddy_group` creates the first buddy read; the backfill for calls' groups made before; push kind `chapter_reply` + `notification_prefs.buddy_replies` + `payload.ts` copy; `message.new` with `chapter_id`, `buddy_read.changed`; `send_book` may point at a chapter; D7's excerpt names the chapter; deletion and export | pgTAP `buddy_reads_test.sql` (§ Buddy reads, pgTAP); `chat_groups_buddy_test.sql` (the creation makes the buddy read too), `chat_groups_push_test.sql` (`chapter_reply`), `realtime_test.sql`, `data_export_test.sql`, `account_deletion_test.sql`; the 1:1 and group suites green | L, ~3 d | **hard** |
| **G12** | **Buddy reads in the app**: `data/buddyReads.ts`, chapter threads in `stores/chat.ts` (keyed by conversation and chapter; the queue's job carries `chapterId`), the veil rule (a pure `chapterOpen(marker, chapter, peeked)` + peeks in `localStorage`), the pill, the buddy read screen, the chapter thread (the chat page in chapter mode, chips „Stelle“ and „Spoiler“), „Wie weit bist du?“, „Kapitel einteilen“ / „Neuer Buddy-Read“, finish and archive, the group info's „Buddy-Reads“, the „Wer liest mit?“ sheet's row, the book card's chapter link, the Einstellungen switch, `copy/buddyRead.ts`, parity; **e2e**: one more step in G4's journey, no new spec („Ida starts the buddy read „Emma“ with three chapters, marks chapter 1 and comments on it; Berit sees the pill, opens chapter 1 through the confirm and sees the comment arrive“) — commenting on a chapter across two browsers and the live channel is what Vitest cannot guard | Vitest: `buddy-read-pure.test.ts` (open / veiled per marker, the end thread, peeks, grouping and page ranges of the setup), the store (routing by chapter, counts, marker), component tests (a veiled row's name and no title, the marker sheet's radios, the spoiler veil hides the words from the accessibility tree, the pill's counts never carry text) | L, ~3 d | normal |
| **G10** | **Docs and words**: SPEC §4.4, §5, §9 (the decision), `docs/parity.md` (Friends, Gruppe, Gruppeninfo, Neue Gruppe, entry from a call, Lesestand, Buddy-Read, Kapitel, „Wie weit bist du?“, push table, Einstellungen, Meldungen), `docs/DESIGN.md` §6 (names over runs, faces, group faces), Datenschutz (groups: who sees what, the excerpt for the Orga, export, deletion), „Was ist neu“ — each package carries its own part; G10 is the final read-through | `docs` only | S, ~0.5 d | simple |

**Release order:** G0–G6 and G8 are the first release: groups from a call and by hand share everything but their entry, and G4 holds the one e2e
journey; G6 may be built before G4. G0b, G11 and G12 are the second: buddy reads with their chapters (the backfill gives every call's group its
buddy read then); if the owner wants chapters on the first day, the first release waits for them (about a week more). G7 can ship on its own any
time (it works in 1:1 too). G9 last. ~27–28 worker days in all.

## Test plan (summary)

- **pgTAP** (`supabase/tests/`): `chat_groups_test.sql`, `chat_groups_inbox_test.sql`, `chat_groups_push_test.sql`, `chat_groups_buddy_test.sql`,
  `message_book_test.sql`, `chat_group_photos_test.sql`, `buddy_reads_test.sql`; extended `realtime_test.sql`, `reports_test.sql`, `account_deletion_test.sql`,
  `data_export_test.sql`, `push_test.sql`, `host_and_ban_test.sql`, `audit_advisors_test.sql` (new FKs indexed, every function's `search_path`).
  The 1:1 suites (`messages_test.sql`, `message_reactions_test.sql`, `message_reply_test.sql`, `chat_media_test.sql`, `chat_voice_test.sql`,
  `blocks_test.sql`) must stay green unchanged: they are the proof that 1:1 did not move.
- **Vitest**: data mappers and previews, the chat and inbox stores for groups, the picker, the create flow, mute, the book card (pure and components),
  push payload and delivery, the storage-cache rule, the buddy reads' veil rule, store and screens.
- **e2e**: one new journey in the existing `chat.spec.ts` (G4: create a group, send in it, it arrives live), and one step more in it for buddy reads
  (G12: comment on a chapter, it arrives live). Nothing else: the entry from a call, mute, roles, blocks, the veil and the card are rules (pgTAP),
  stores or pure functions (Vitest). Never a CI flows run by hand.

## Risks

- **Touching the core of a working chat.** Mitigated by the shape check (groups are invisible to 1:1 paths), a single write gate, the 1:1 suites
  unchanged, and a hard-tier worker for G1–G2.
- **Database CPU.** In r10 about forty members at once saturated the Free plan's Nano compute (shared, 0.5 GB). Pro runs on **Micro** (shared CPU,
  1 GB RAM, 60 direct connections, 200 pooler clients), paid by the plan's $10 compute credit: more room, still shared. A project upgraded from Free
  keeps Nano until its compute is changed (Supabase does not upgrade it by itself; the change costs a couple of minutes of downtime), so the
  owner checks Settings → Infrastructure once. If the CPU chart still binds with groups, the lever is a compute add-on: **Small** ($15 a month,
  2 GB) or **Medium** ($60, 4 GB), both still shared CPU; dedicated vCPUs start at Large ($110). The discipline stays because it is what keeps a
  small instance enough: group reads are set-based and one call per screen, the picker reuses the inbox, the list stays one `inbox()` call,
  `rpc-load.spec.ts` runs before and after G3. The risk is smaller than the plan's first draft said: „watch the CPU chart“, not „it saturates“.
- **Realtime limits:** on Pro, 500 a second and 5 M a month are far above a reading circle's use (above); G2 checks one burst. Hardly a risk now.
- **Egress** from photos in groups: ~1–3 % of Pro's quotas (above); smaller group photos and the service worker's cache keep it there. A small risk.
- **Edge Function calls** from group push: they fit Pro's 2 M even per recipient; one call per message (G5) keeps the margin. A small risk.
- **Social risk**: an unwanted joiner in an „Alle“ call; mitigated by the author deciding when to create the group, D17's closing, admin removal,
  per-pair blocks and the message report. And the other way round, a member put into a chat she did not want (open question 7): the notification
  and the first-open note say why she is in and how to leave, and leaving keeps her in the read.
- **A spoiler through a side door**: the veil is the app's, so every place outside a thread (the pill, the chapter list, Friends' list, push, the
  book card) carries counts and names only, never a comment's words or a veiled chapter's title; G12's component tests pin it.
