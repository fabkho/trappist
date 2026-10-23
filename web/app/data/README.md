# `app/data/` — the data layer

Framework-free TypeScript between the stores and Supabase (`web/AGENTS.md`: page → Pinia store →
repository here → `useBackend()`). No Nuxt auto-imports, so Vitest drives every file in plain Node
against the local stack (`web/tests/`). Every rule lives in the database; this layer sends, reads
back and turns refusals into German. Screens never import from here directly — their store does.

| File | What |
|---|---|
| `createSupabaseClient.ts` | The one client configuration (app and tests). |
| `auth.ts` | `createAuth(client)`: email code sign-in/up, `translateAuthError`. |
| `profile.ts` | `createProfile(client)`: the profile wizard, profile tab and gate; pure helpers. |
| `more.ts` | "Mehr über dich": the reading languages' keys, limits, `isSingleEmoji`, `parseEmojis`, `normaliseInstagram|Tiktok|Fable|Bookie|Reado`, `platformUrl` (where each of the six links leads), `goodreadsProblem|Link`, the shapes `MoreAboutMe` and `Handles` (six links), `JOB_MAX`. |
| `profileEdit.ts` | Profil bearbeiten's rows: the row keys and groups, which row a refused write belongs to (`rowOfRefusal`), where an old section address leads (`rowOfSection`), `?feld=` links, the name chips under an empty link platform (`nameChips`). |
| `members.ts` | `createMembers(client)`: the map's markers and one member's profile sheet. |
| `connections.ts` | `createConnections(client)`: connect requests (ask, answer, withdraw, state), `translateConnectionError`. |
| `inbox.ts` | `createInbox(client)`: the inbox (conversations, requests both ways), the tab dot's counts, `conversationWith`. |
| `chat.ts` | `createChat(client)`: one conversation, a 1:1 or a group (pages, send, read, reactions and the reply's original through `conversation_reactions` / `conversation_message`, phone sharing, the host's `hostOpen`), `translateChatError`; `ConversationInfo` is `direct \| group`. |
| `feed.ts` | `createFeed(client)`: the Feed (page, pinned, post, create, edit, remove, react, reactors, report, comments / comment / editComment / removeComment / reportComment, and the Orga's pin / hide / unhide / delete of a post and of a comment); `translateFeedError`, `FEED_ERRORS`, `toFeedPost`, `toFeedComment`, `withReaction`, `withoutComment`, `topReactions`. |
| `reactions.ts` | The chat's six emoji (`REACTIONS`, `isReaction`), shared by the chat and the Feed. |
| `realtime.ts` | `subscribeToMember(client, memberId, handlers)`: her private live channel, typed events. |
| `safety.ts` | `createSafety(client)`: block, unblock, the block list, report; `translateSafetyError`. |
| `account.ts` | `createAccount(client)`: delete her account (photo, database, session), export her data as a file, hide an admin's profile from members. |
| `notifications.ts` | `createNotificationPrefs(client)`: the nine notification toggles (the chat's three, the Feed's six). |
| `options.ts` | `createOptions(client)`: the genres, drinks and hobbies (the Orga's lists): read, and the Orga's add, rename, move, retire, restore; `offeredOptions`, `choiceOptions`, `optionNames`, the device cache, `translateOptionError`. |
| `admin.ts` | `createAdmin(client)`: the Orga tab (overview, birthdays, weekends, invites, members, reports, ban, Protokoll) and `myRole()`; `inviteLink`, `inviteCodeFromQuery`, `translateAdminError`. |
| `cities.ts` | `searchCities(query, fetchImpl?, opts)`: city search, Geoapify (with a key) or Photon (without). |
| `checks.ts` | The database's rules, checked on the device before the wizard queues a write. |
| `draft.ts` | The wizard's draft on the device: per-step answers until the database confirms them. |
| `saveQueue.ts`, `queueOwnership.ts` | Re-exports of the chat layer's `queue.ts` (`web/layers/chat/`): `createSaveQueue`, ordered background writes with retry, backoff, persistence, and which tab owns which queue (`claimQueue`, the tab id stays at `trappist.tabId`). |
| `buddyReads.ts` | Buddy reads: `createBuddyReads(client)` (`buddy_read`, `group_buddy_reads`, the admins' calls, her marker), the mappers, `createBuddyReadAdapter` (the chat layer's `BuddyReadAdapter`; her peeks in the device's storage). The comments are `createChat`'s (`chapterId`). |
| `groups.ts`, `groupErrors.ts` | Group chats: `createGroups(client)` (`group_info`, leave, roles), the mappers of `group_info` and of a group's `inbox()` row, `GroupInfo`, `createGroupAdapter` / `createChatAdapter` (the chat layer's contract, `layers/chat/app/types/adapter.ts`), and the German of the group functions' refusals. |
| `initialsAvatar.ts` | `initialsAvatar(userId, name)`: the no-photo fallback. |
| `result.ts` | `Loaded<T>`: `{ data, error: null } \| { data: null, error }`; `Done`: `{ error: string \| null }`. |

## `createProfile(client)` — the signed-in member's own profile

Writes resolve to `Saved = { error: string | null; field: ProfileField | null }`: `error` is the
German sentence to show, `field` the input it belongs under (`name`, `birthDate`, `city`, `genres`,
`genreOther`, `bio`, `books`, `invite`, `avatar`), or `null` for a banner over the form. Nothing
throws for something a member can cause.

```ts
const profile = createProfile(useBackend()!)

getOwnProfile(): Promise<Loaded<OwnProfile>>        // fields (birthDate: ISO, hers only), topBooks/hateBooks,
                                                    // weekendIds, weekends (hers, readable ones), avatarUrl,
                                                    // more (MoreAboutMe), handles (her six links), job (Beruf),
                                                    // wizardStep, completedAt, isComplete
listActiveWeekends(): Promise<Loaded<Weekend[]>>    // { id, title, volume, startsOn, endsOn, location }, newest first
redeemInvite(code): Promise<Loaded<Weekend>>        // "Einladungscode einlösen": the code's weekend becomes hers
saveAboutYou({ name, birthDate, city, city2?, job? }): Promise<Saved>   // birthDate 'YYYY-MM-DD'; city: Place = { name, lat, lng };
                                                    // city2 (Zweiter Ort, optional): left out = unchanged, null removes it;
                                                    // job (Beruf, ≤ 60): left out = unchanged, '' removes it
setName(name): Promise<Saved>
setGenres(genres: Genre[], other?: string): Promise<Saved> // any number of distinct keys (none too), order kept;
                                                    // `other` only kept with 'andere' among them
setBooks(kind: 'top' | 'hate' | 'sub', items: BookInput[]): Promise<Saved>  // ≤ 10, in order, atomically;
                                                    // BookInput.coverSource = the picked suggestion's cover URL:
                                                    // our server keeps a copy, the book is saved with it (no source:
                                                    // the cover it has stays; a failure saves it without)
setBio(bio: string | null): Promise<Saved>          // blank or null removes it
setJob(job: string | null): Promise<Saved>          // her Beruf, ≤ 60 characters; blank or null removes it
passStep(step: PassableStep): Promise<Saved>        // she left this step forwards (saved or skipped)
uploadAvatar(photo: Blob): Promise<Loaded<{ path, url }>>  // JPEG/WebP ≤ 2 MB → {user_id}/avatar.jpg
removeAvatar(): Promise<Saved>                      // object and avatar_path both gone
completeProfile(): Promise<Completion>              // { completedAt } or { error, missing: MissingField[] }
setMore(more: MoreFields): Promise<Saved>           // "Mehr über dich", the public fields; [] / blank = not given
setHandles({ instagram, goodreads, reado, tiktok, fable, bookie }): Promise<Loaded<Handles>>  // all six are sent (a missing one is removed);
                                                    // connected members only see them; all blank removes
saveMore(input: MoreInput): Promise<Saved>          // the whole step: setMore + setBooks('sub') + setHandles
```

Pure, no client needed: `resumeStep(profile)`, `stepIsFilled(step, profile)`, `ageFrom(birthDate)`
(exact, as the database counts it, on `berlinDay()`: the German day, not the device's), `birthdayIn(birthDate, year)` (29 February on the 28th in a common
year), `birthDateRange()` (`{ earliest, latest }`, ISO, for a date input's `min`/`max`),
`birthDateInRange(birthDate)`, `parseIsoDate`, `berlinDay(at)` (`YYYY-MM-DD` in Europe/Berlin), `explainProfileError(message)` /
`translateProfileError(message)`, `parseMissing(message)`, `avatarPublicUrl(client, path)`
(`members.ts` uses it for other members' photos), and the constants `WIZARD_STEPS`, `GENRES`,
`BIO_MAX`, `GENRE_OTHER_MAX`, `BOOK_TITLE_MAX`, `BOOK_AUTHOR_MAX`, `BOOKS_MAX`, `TOP_BOOKS_MIN`,
`NAME_MIN`/`NAME_MAX` for counters and `maxlength`.

### What the database does for you

- **Pin.** `saveAboutYou` sends the city *centre* from the search. The database stores a random point
  within ~2 km instead (rounded to 6 decimals) and never the centre. Saving back the stored place from
  `getOwnProfile` unchanged keeps the pin; any other point is jittered afresh. Outside Germany is
  refused (`field: 'city'`).
- **A second place** (Zweitwohnsitz, test round 10) is the same data one more time: `city2`, its own
  jittered `lat2`/`lng2`, optional and removable (`city2: null`). It needs a first place, two equal
  cities are one place (the database drops the duplicate, the forms refuse it first: `samePlace` in
  `app/utils/places.ts`), and the three columns move together (`profiles_location2_complete`, sentence
  on `field: 'city2'`).
- **Date of birth (M5).** The full date, required. It must make her 18–99 years old *today*, judged
  when it is written ("Bitte gib ein Geburtsdatum an, mit dem du zwischen 18 und 99 Jahre alt bist.",
  `field: 'birthDate'`). **Members only ever see the age** (`age_from`, exact): the column is outside
  the table's select grant, so nobody reads it from `profiles` — not even she; `getOwnProfile` reads
  hers through `own_birth_date()` (a GET). Admins read dates through the Orga functions only. Existing
  rows were migrated to 1 January of their year (the age the year gave).
- **Genres.** Any number of distinct keys from the Orga's list, none included (no maximum since
  `20270316120000_onboarding_optional.sql`); `OwnProfile.genres` is `[]` until she has chosen. Refused with
  `field: 'genres'`: a repeat ("Jedes Genre kannst du nur einmal wählen."), an unknown key ("Bitte wähle Genres
  aus der Liste.").
- **Text.** Trimmed; blank is absent. Choosing genres without `andere` drops `genreOther`.
- **Completion.** `completed_at` is set by `completeProfile()` only — the update grant does not
  include it. Required: name, date of birth and a city with its coordinates (the second place is a
  bonus, like her genres and her books). Everything else is a
  bonus: her genres and the three book lists (each none to ten: `BOOKS_MAX`), the photo, the bio and
  „Mehr über dich“. No weekend: they come from invite codes and the Orga (below), so someone who
  joined with a code of the Orga's completes without one. Refused with e.g. "Für dein Profil fehlt
  noch: Geburtsdatum und Wohnort." and `missing: ['birth_date', 'city']`.
- **Gate.** Until complete, a member reads only her own profile, books and weekend links; once
  complete she reads every *complete* member. Incomplete profiles are invisible to everyone but their
  owner. Admins read everything. The navigation gate (#5) sits on top of this, not instead of it.

### Editing a complete profile (decided)

A complete profile stays complete. The same setters serve the profile tab, and they refuse to drop
below the minimum instead of quietly locking her out of the map again: emptying name/date of birth/city →
"Name, Geburtsdatum und Wohnort gehören zu deinem Profil …", whatever writes the row (`profiles_keep_minimum`).
Everything else is a bonus and may go: the genres, any book list, the photo, the bio. Swapping for
other values is always fine.

### Weekends

**Weekends come from invite codes, not from her** (decided). Each invite code may belong
to a weekend: signing up with it links her to that weekend (when the code is paid for, on
confirmation), and `redeemInvite(code)` ("Einladungscode einlösen", Profil bearbeiten) adds another
weekend's code later, for one use of the code. She has no way to pick, swap or remove them: no
setter, and `profile_weekends` takes no insert or delete from her. The Orga adds and removes them
(`addMemberWeekend` / `removeMemberWeekend` in `admin.ts`, logged). `OwnProfile.weekends` are hers as
she can read them, newest first; a retired weekend is unreadable to members, so it is in
`weekendIds` but not in `weekends`. Refusals of `redeemInvite`, all `field: 'invite'`:

| Key | Sentence |
|---|---|
| `invite_code_required` | Bitte gib einen Einladungscode ein. |
| `invite_code_invalid` | Diesen Einladungscode kennen wir nicht. |
| `invite_code_no_weekend` | Dieser Code gehört zu keinem Wochenende. Frag die Orga nach dem Code deines Wochenendes. |
| `invite_weekend_already_yours` | Dieses Wochenende gehört schon zu deinem Profil. |
| `invite_code_revoked` | Dieser Einladungscode gilt nicht mehr. |
| `invite_code_expired` | Dieser Einladungscode ist abgelaufen. |
| `invite_code_exhausted` | Dieser Einladungscode ist schon aufgebraucht. |

### Resuming the wizard (`resumeStep`)

Steps: `about` → `photo` → `weekends-genre` (the genres; the key is historic) → `top` → `hate` → `bio` → `more` → `done`.
Only `about` is required; every other step is optional ("Überspringen"). `profiles.wizard_step` records the **furthest step she has moved past**, saved or
skipped; the screens call `passStep(step)` when she leaves a step forwards ("Weiter" or
"Überspringen"). The database never lets it move backwards.

`resumeStep(profile)` returns:
1. `done` if the profile is complete;
2. otherwise the first step that is **not passed yet**, or **required and not filled** (so a skipped
   photo is not asked again, an emptied required step is);
3. `more` if everything is passed and filled but completion never ran. The wizard calls `completeProfile()` when she
   leaves `about` (the profile exists from then on, `useWizardStore.finish(next)`); a profile that is complete is
   `done` here, and the bonus steps stay open to it by address (the card „Profil vervollständigen“ on Mein Profil
   opens the first empty one).

### Photo

`uploadAvatar(blob)`: the screen crops square and resizes to ≤ 1024 px first; the bucket takes JPEG
or WebP up to 2 MB (storage refuses others: "Bitte wähle ein Foto im Format JPEG oder WebP." / "Das
Foto ist zu groß. Es darf höchstens 2 MB haben."). Every upload is a new object
`{user_id}/avatar-<unix ms>.jpg` (`newAvatarPath`) plus its 256 px face `…-256.jpg`; the previous pair is deleted after
the profile points at the new one. The name is the version: `avatarUrl` is the plain public URL, no `?v=`, so a
profile write that does not touch the photo never changes it (and no member downloads the photo again). Photos
from before keep `{user_id}/avatar.jpg` until the next upload. Without a photo, `initialsAvatar(userId, name)` gives `{ initials, fill }`.

## `createMembers(client)` — other members, on the map and in the sheet

Who may see whom is one rule in the database, `member_visible(id)`: both profiles complete (blocks,
#19, join there and nowhere else; the gate policies on `profiles`, `books`, `profile_weekends` use it
too). An admin is no exception here: the map is the members' view, not an admin view.

```ts
const members = createMembers(useBackend()!)

listMapMembers(): Promise<Loaded<MapMember[]>>        // one call (rpc map_members), sorted by name
getMemberProfile(id, { handles? = true }): Promise<Loaded<MemberProfile>>  // rpc member_profile (+ member_handles unless handles: false); MEMBER_UNAVAILABLE if not visible
```

- **`MapMember`** `{ id, name, age, city, lat, lng, avatarUrl, weekendIds, isMe, isHost }`: every member she
  may see, **herself included** (`isMe: true`, exactly one). `lat`/`lng` are the stored jittered pin.
  `weekendIds` are all her links, retired weekends too: the weekend filter offers active weekends
  (`listActiveWeekends`), so a retired id just matches no chip. `avatarUrl` is versioned like
  `getOwnProfile`'s; null → `initialsAvatar(id, name)`. A member whose own profile is not complete
  gets `[]` — nobody, herself included (the map is locked for her anyway).
- **Covers.** `Book` (`topBooks`, `hateBooks`, `more.subBooks`) has `cover`, and each `Screen` of `MoreAboutMe.screens`
  (`{title, kind, tmdbId, year, cover}`, her Serien & Filme, `public.screens`): the **public URL of our stored copy** in the bucket `covers`
  (`coverPublicUrl`), or `null` where there is none yet (draw the cloth with `UiCover`). They are never an Apple,
  Open Library or Wikipedia URL, so a viewer's phone talks to Supabase only. Books are filled when a suggestion is
  picked (`setBooks`), posters when `setMore` / `saveMore` saves her list (`ScreenInput.posterSource`, the TMDB path of
  the suggestion she picked: the function `screens` keeps the picture once, `set_screens` writes the list; a save
  waits at most ~6 s per poster and never fails because of it); older rows by the backfills (README, "Covers:
  backfill", "Serien & Filme (TMDB)"). `member_profile` returns the paths, `getMemberProfile` and
  `getOwnProfile` turn them into URLs.
- **`MemberProfile`** `{ id, name, age, birthday, job, city, avatarUrl, weekends, genres, genreOther, topBooks,
  hateBooks, bio, isHost, more, handles }`: what the sheet shows (spec 4.3). `birthday` is her birthday's day and
  month as `MM-DD`, never the year; `job` her Beruf. `handles` (the six external links) come from `member_handles()` and are null unless the two are connected (and see each other). Never a phone number (there is none) or anything
  from `accounts`, no pin. `weekends` (`[{ id, title, volume, starts_on }]`, retired weekends included) is what
  `member_profile()` hands over: how each one reads is `weekendLabel()` (`app/copy/volumes.ts` — its title if it has
  one, else „Volume N“), a weekend that is a Volume carries its number, one with a title of its own carries `null`.
  Somebody she may not see (unfinished, unknown, a malformed id; later blocked) reads the
  same: `error: MEMBER_UNAVAILABLE` ("Dieses Profil ist gerade nicht zu sehen.").
- **Into `components/profile/ProfileBody.vue`:** `weekends` ← `MemberProfile.weekends` (drawn with `weekendLabel`,
  `weekendsLine`), `genres` ←
  `genreNames(genres, genreOther)` (`app/copy/genres.ts`), `top` ← `topBooks`, `hate` ← `hateBooks`,
  `about` ← `bio`. The sheet's head: `name`, `avatarUrl` (or initials), meta `` `${age} · ${city}` ``
  as on Mein Profil.
- **`isHost`** (M5) is a public fact: she is the Gastgeberin, and the screens show a small label. It
  is the only account fact a member sees; never a role, never a date of birth (`age` is computed by
  the database). A **banned** member is invisible like an unfinished one, both ways.

## `createConnections(client)` — connect requests

Every call resolves to `Loaded<Connection>`, `Connection = { state, id }`: the state the button shows
next and the id to act on it with (null for `none`), or a German sentence.

```ts
const connections = createConnections(useBackend()!)

state(memberId): Promise<Loaded<Connection>>             // rpc connection_state
request(memberId): Promise<Loaded<Connection>>           // rpc request_connection → requested
respond(connectionId, accept): Promise<Loaded<Connection>> // rpc respond_connection → connected | none
withdraw(connectionId): Promise<Loaded<Connection>>      // rpc withdraw_connection → none
```

| `state` | Means | Button (docs/DESIGN.md §7) | `id` for |
|---|---|---|---|
| `none` | nothing between them | Verbinden → `request` | — |
| `requested` | she asked, no answer | Angefragt → confirm → `withdraw(id)` | withdraw |
| `incoming` | the other one asked her | Annehmen / Ablehnen → `respond(id, true/false)` | answering |
| `connected` | accepted | Nachricht | M3's conversation |

**A decline is never revealed.** To the member who asked, a declined request is `requested` forever:
asking again is refused like any waiting request ("Deine Anfrage ist schon unterwegs."), she can
withdraw it (→ `none`), and asking once more after that "works" (→ `requested`, new id) but reaches
nobody. The member who declined sees `none` and may ask herself later: that turns the old row into a
fresh pending request in her direction. So nobody is asked twice by the same member after a no, and
the no is never seen. The raw table hides it too: the two members may select only `id`,
`requester_id`, `addressee_id`, `created_at` of their own row (not `status`), and a declined request
she withdrew is gone for her like a deleted one.

Rules, all the database's: both complete and visible to each other, not herself, one row per pair;
only the addressee answers, only while pending; only the requester withdraws; **no limit on requests
per day** (the 20-per-24-hours brake for members, and the Orga's and the host's exemption with it,
was dropped on 2026-10-15, r10-no-request-cap), so no hint and no countdown:
`connection_rate_limited` is gone. After a
refusal about the pair (already asked, asked by her, connected) call `state()` again; the button
was out of date.

`translateConnectionError(message)`, by key:

| Key | Sentence |
|---|---|
| `connection_self` | Mit dir selbst kannst du dich nicht verbinden. |
| `connection_profile_incomplete` | Verbinden kannst du dich, sobald dein Profil vollständig ist. |
| `connection_member_unavailable` | Dieses Mitglied ist gerade nicht zu erreichen. |
| `connection_requester_hidden` | Du bist für Mitglieder ausgeblendet. Mach dich in den Einstellungen sichtbar, um jemanden anzufragen. |
| `connection_already_requested` | Deine Anfrage ist schon unterwegs. |
| `connection_already_connected` | Ihr seid schon verbunden. |
| `connection_incoming_pending` | Sie hat dich schon angefragt. Du kannst ihre Anfrage annehmen. |
| `connection_not_found` | Diese Anfrage gibt es nicht mehr. |
| `connection_not_pending` | Diese Anfrage ist schon beantwortet. |
| `connection_answer_required` | Bitte nimm die Anfrage an oder lehne sie ab. |

Anything else (offline, session expired, unexplained) is `translateProfileError`'s sentence.

## `createInbox(client)` — the inbox tab (#15)

```ts
const inbox = createInbox(useBackend()!)

inbox(): Promise<Loaded<Inbox>>                    // rpc inbox
summary(): Promise<Loaded<InboxSummary>>           // rpc inbox_summary: the tab dot
conversationWith(memberId): Promise<Loaded<string | null>>  // rpc conversation_with: "Nachricht"
```

```ts
type Inbox = {
  conversations: InboxConversation[]   // newest activity first
  incoming: InboxRequest[]             // pending, asked her; newest first
  outgoing: InboxRequest[]             // pending as she sees it ("Angefragt"); newest first
  unreadTotal: number
}
type InboxConversation = InboxDirect | InboxGroup   // `kind` says which; both have conversationId, name, lastMessage, unread
type InboxGroup = {                  // a group (docs/plans/groups.md): title as `name`, `photoUrl` / `bookCover` / two `faces`, `memberCount`,
  kind: 'group', conversationId, name, ...,        // `muted`, `unread` capped by the database at 100 (show „99+“); `last` rebuilds the line live
  lastMessage: { preview: 'Mira: …' } | null       // already worded: the sender's first name, or the system line's sentence (`groupPreview`)
}
type InboxDirect = {
  kind: 'direct',
  conversationId, memberId: string | null, name, avatarUrl: string | null,   // null → initialsAvatar(memberId, name)
  isHost: boolean,                     // she is the Gastgeberin (the conversation may have no connection)
  departed: boolean,                   // she deleted her account: memberId null, name "Gelöschtes Mitglied", read-only
  lastMessage: { kind: 'text' | 'phone_share' | 'system', preview: string, at: string, mine: boolean } | null,
  unread: number                       // the other member's messages she has not read
}
type InboxRequest = { connectionId, memberId, name, avatarUrl, city, isHost, requestedAt }
type InboxSummary = { unreadTotal, unreadConversations, incomingRequests, hasNews }  // hasNews → the dot
```

- `preview` is worded already: the text (whitespace folded; the database sends the first 200
  characters), "Telefonnummer geteilt" for a shared number (`PHONE_SHARED_PREVIEW`; the number never
  goes into the list), "Ihr seid jetzt verbunden." for the line that opens a conversation. The screen
  prefixes "Du: " when `mine`. `messagePreview(kind, body)` is the same rule, for a row patched from a
  live `message.new`. A book card reads "Lesestand: Middlemarch, S. 120" / "Beendet: Middlemarch ★★★★☆" /
  "Stelle: Middlemarch" (`bookPreview`, G7): the row's `last_book` carries the card; a row without it says "Lesestand".
- Requests are answered and taken back with `createConnections`: `respond(connectionId, accept)` for
  incoming, `withdraw(connectionId)` for outgoing. **A decline is never revealed** here either: a
  request she sent that was declined stays in `outgoing`; the member who declined no longer has it in
  `incoming`.
- Unread counts only messages from the other member with no `read_at`; her own and the system line
  never count. `unreadTotal` is their sum.
- A conversation, request or member she may not see (unfinished, blocked either way, #19) is not
  listed. A conversation whose other member **deleted her account** (#21) stays, `departed: true`:
  `memberId` and `avatarUrl` null, `name` "Gelöschtes Mitglied" (`DELETED_MEMBER_NAME`), her lines
  still there and still counted as unread until read; there is no profile to open and nothing can be
  sent (the chat shows no composer). When the other member deletes her account too, it is gone.

## `createChat(client)` — one conversation (#16, #17)

```ts
const chat = createChat(useBackend()!)

messages(conversationId, { before?, limit = 50 }?): Promise<Loaded<MessagePage>>  // newest first
messagesSince(conversationId, after): Promise<Loaded<Message[]>>  // oldest first, ≤ 200: the catch-up
send(conversationId, body, clientId): Promise<Loaded<Message>>    // rpc send_message
markRead(conversationId, upTo?): Promise<Loaded<number>>          // rpc mark_read → newly read
info(conversationId): Promise<Loaded<ConversationInfo>>           // { conversationId, memberId, name, avatarUrl, departed, isHost }
hostOpen(memberId): Promise<Loaded<string>>                       // the host only: rpc host_open_conversation
sharePhone(conversationId, clientId): Promise<Loaded<Message>>    // rpc share_phone
setPhone(phone | null): Promise<Loaded<string | null>>            // rpc set_phone → E.164, null removes
getOwnPhone(): Promise<Loaded<string | null>>                     // rpc own_phone
```

```ts
type Message = {
  id, conversationId,
  senderId: string | null,             // null: a system line, or (text/phone_share) a member who left
  kind: 'text' | 'phone_share' | 'system',
  body: string,                        // text | the shared number (E.164) | a system key
  clientId: string | null,             // the sending device's id; null for system lines
  createdAt: string, readAt: string | null
}
type MessagePage = { messages: Message[]; hasMore: boolean }
```

- **Paging.** `messages(id)` is the newest 50; `messages(id, { before: oldest.createdAt })` the 50
  before. Pass `createdAt` back exactly as it came (microseconds; not through `Date`).
- **Sending.** Make a `clientId` per message (`newClientId()`) when she taps send, keep it with the
  queued job, and send it with every try: a retry after a lost answer resolves to the **same row**
  (`unique (sender_id, client_id)`), never a second message. Match the optimistic bubble to the row
  (and to the live `message.new` from her other devices) by `clientId`. The body is trimmed; 1–2000
  characters (`MESSAGE_MAX`). **30 messages per minute** per member (`MESSAGES_PER_MINUTE`, texts and
  shared numbers together); a retry of one already sent never counts.
- **Who may write.** Only the two members of a connected pair — or of a conversation the host opened
  (M5) — who can see each other (both complete, no block either way, #19, neither banned). Everything else — a stranger, a third member, a pending, declined
  or withdrawn request, an unfinished member, no such conversation — is one sentence,
  "Dieses Gespräch ist gerade nicht verfügbar.", so nothing is learned from the refusal.
- **Reading.** `markRead(id)` once the chat is on screen and visible; it marks the other member's
  messages up to `upTo` (default now) and never her own. Whether the sender is shown "Gelesen" is the
  chat screen's decision; the data is there (`readAt`, live `message.read`).
- **System lines.** `systemText(body)` words them (`SYSTEM_TEXTS`): `connected` → "Ihr seid jetzt
  verbunden.", `host_opened` → "Die Gastgeberin hat dieses Gespräch begonnen." (M5). The database stores the key, the app the words.
- **Phone number (#17).** Never on the profile and never readable by anyone through any table, view,
  the map, the sheet, the inbox or an admin: it is stored privately (`member_phones`, no grant, no
  policy) and read back only by her (`getOwnPhone`, to prefill the share dialog). `setPhone` accepts
  what she types — `0151 2345 6789`, `+49 (0)30 123 45-67`, `0043 664 1234567` — and returns the stored
  E.164 form (`+4915123456789`; a leading 0 is German). `sharePhone(id, clientId)` posts a
  `phone_share` message with the number **as it is now** into that one conversation (a snapshot: later
  changes or removal leave it; sharing again shares the new one). Without a stored number it is
  refused ("Gib zuerst deine Telefonnummer ein …"): call `setPhone` first, then share. Render
  `phone_share` as a number card with "Anrufen" (`tel:${body}`) and "Kopieren".
- **A member who left (#21).** `info(id).departed`: the other member deleted her account. The
  conversation is read-only (`send`/`sharePhone` are refused with the unavailable sentence;
  `messages`, `messagesSince` and `markRead` work). Her messages have `senderId: null`
  (`isFromDeletedMember(m)`: not a system line) — draw them on her side, signed "Gelöschtes
  Mitglied"; a number she had shared is cleared (`body: ''`), so draw the card without "Anrufen".
  Unread counts them (`kind !== 'system'` and not hers), so `markRead` clears them.
- **The host (M5).** `hostOpen(memberId)` is the Gastgeberin's alone ("Gratulieren", "Schreiben" in
  the Orga tab): it opens a conversation with any member she can see, without a connection, or
  resolves to the one the two already have (idempotent; `conversationWith` finds it as well). It starts
  with a `host_opened` system line; then both write with `send` under the usual rules (rate limit,
  `clientId`). The member may block her like anybody. If the two connect later, the connection joins
  this conversation (one per pair). Refused for every other member and every other admin ("Nur die
  Gastgeberin kann ein Gespräch ohne Verbindung beginnen."), for somebody she cannot see ("Diesem
  Mitglied kannst du gerade nicht schreiben."), while her own profile is not complete.
  `info(id).isHost` / inbox `isHost` tell the screens to show "Gastgeberin".

`translateChatError(message)` (also used by `createInbox`), by key:

| Key | Sentence |
|---|---|
| `message_conversation_unavailable` | Dieses Gespräch ist gerade nicht verfügbar. |
| `message_empty` | Schreib zuerst etwas. |
| `message_too_long` | Eine Nachricht darf höchstens 2000 Zeichen lang sein. |
| `message_rate_limited` | Du hast gerade sehr viele Nachrichten geschickt. Bitte warte einen Moment. |
| `message_client_id_required` | Die Nachricht konnte nicht gesendet werden. Bitte versuch es noch einmal. |
| `message_client_id_reused` | Die Nachricht konnte nicht gesendet werden. Bitte versuch es noch einmal. |
| `phone_invalid` | Das sieht nicht nach einer Telefonnummer aus. Bitte gib sie mit Vorwahl ein, z. B. 0151 23456789. |
| `phone_missing` | Gib zuerst deine Telefonnummer ein, dann kannst du sie teilen. |
| `host_only` | Nur die Gastgeberin kann ein Gespräch ohne Verbindung beginnen. |
| `host_profile_incomplete` | Vervollständige zuerst dein Profil, dann kannst du anderen schreiben. |
| `host_member_unavailable` | Diesem Mitglied kannst du gerade nicht schreiben. |
| `account_banned` | Dein Konto ist gesperrt. Wende dich bitte an die Organisatorin. (any layer: her old token) |

Anything else (offline, session expired, unexplained) is `translateProfileError`'s sentence; offline
and "Da ist etwas schiefgegangen" are worth retrying with the same `clientId`, the keys above are not.

### The book card (G7, `data/bookMoment.ts`)

- A message of kind `book` carries `book` (`messages.book`, jsonb: `status` reading | finished | quote, `title`, `author`, `cover`, `isbn`,
  `progress_page`, `page_count`, `rating`, `verdict`, `quote`, `quote_page`; the database's `message_book_valid`) and her optional words in `body`.
  `toMessage` maps it to `Message.book` (the cover still the path in `covers`; `coverPublicUrl` makes the URL).
- `sendBook(conversationId, book, body, clientId, replyTo?)` posts it (`send_book`: 1:1 or a group she is in; idempotent on `clientId`; nulls dropped,
  strings trimmed, the ISBN kept as digits). `keepCover(source)` has our server keep a picked book's cover first (`books` `{store}`, 6 s at most, else
  `null`); the store does it before the job is queued, so a retry never asks again. Refusals: `message_book_invalid` and the usual message ones.
- `data/bookMoment.ts` is the part the Feed's book posts (`data/feedBook.ts` re-exports it) and the chat's cards share, framework-free: `BookMoment`,
  `bookProgress`, `starsText`, the draft (`BookDraft`, `bookDraftProblem`), `bookPayload` (Feed) and `messageBookPayload` (chat, three statuses),
  `toMessageBook`, `bookPreview`.

## `subscribeToMember(client, memberId, handlers)` — live (#15, #16)

One private Realtime channel per member, topic **`member:<her id>`** (`memberTopic(id)`). The database
broadcasts into it from triggers and decides what each event says; one subscription per signed-in
device feeds the inbox, the tab dot and an open chat.

```ts
const live = subscribeToMember(useBackend()!, myId, {
  onEvent(event: RealtimeEvent) {},
  onStatus(status: 'connecting' | 'live' | 'reconnecting' | 'refused' | 'closed') {},
  onResync(reason: 'rejoin' | 'coldStart') {}, // reload from the tables: after a drop, and once 3 s after the first join
})
await live.ready          // true once live, false if refused; never rejects
live.status()
await live.unsubscribe()  // on sign-out
```

| `event.type` | Fields | Sent to | When |
|---|---|---|---|
| `message.new` | `message: Message` (the whole row) | both members of the conversation | any message, hers included (her other devices; match by `clientId`), the system line of a new conversation, a shared number |
| `message.read` | `conversationId, readerId, upTo, readAt` | both members | `readerId` read the other's messages up to `upTo` (the newest just read, inclusive) |
| `inbox.changed` | `memberId, state` (`none \| requested \| incoming \| connected`) | each member whose own view of the pair changed | a request arrives or is sent, accepted (the conversation exists by then), withdrawn, declined (to the member who declined only) |

On the wire (the broadcast payloads, snake_case; each also carries an `id` of the broadcast itself):
`message.new` → the `messages` row `{ id, conversation_id, sender_id, kind, body, client_id, created_at,
read_at }`; `message.read` → `{ conversation_id, reader_id, up_to, read_at }`; `inbox.changed` →
`{ member_id, state }`. `toRealtimeEvent(event, payload)` maps them.

- **Authorised by the database.** Joining a private channel is a select on `realtime.messages`
  as her; the policy allows only `realtime.topic() = 'member:' || auth.uid()`. Anybody else's topic is
  refused (`status` `refused`, `ready` → false, not retried). There is no insert policy: nobody but
  the database sends on a member topic. On the hosted project, also switch off "Allow public access"
  in the Realtime settings.
- **A block never travels.** Nothing crosses a block: no `message.new`, `message.read` or
  `inbox.changed` between the two, neither when it is set nor when it is lifted. Only the member who
  blocks hears it, on her own devices: `inbox.changed` with `state: 'none'` on a block, the state now
  on an unblock. When a member deletes her account, the members she was connected with get
  `inbox.changed` `none` for her: reload `inbox()`, the conversation is there as `departed`.
- **A decline never travels.** `inbox.changed` goes only to a member whose view (`connection_view`)
  changed, so the member whose request was declined does not even get an event.
- **Missed events.** Broadcast only reaches a connected device. supabase-js rejoins by itself after a
  drop (`reconnecting` → `live`), then `onResync` fires: reload `inbox()` and, for an open chat,
  `messagesSince(id, newest.createdAt)`; drop duplicates by `id`. A Realtime server that was idle
  starts streaming a moment after the first join, so `onResync` also fires once
  `COLD_START_RESYNC_MS` (3 s) after the first `live` (`reason` `coldStart`; a drop is `rejoin`). The tables are
  the source of truth. `stores/realtime.ts` skips the cold start of a channel it replaced on a return to the
  foreground and read for right away (r10: one return, one read).

## `createSafety(client)` — block and report (#19, #20)

```ts
const safety = createSafety(useBackend()!)

block(memberId): Promise<Done>                     // rpc block_member; twice is harmless
unblock(memberId): Promise<Done>                   // rpc unblock_member; twice is harmless
listBlocks(): Promise<Loaded<BlockedMember[]>>     // rpc my_blocks: { memberId, name, avatarUrl, blockedAt }, newest first
report(memberId, { reason, note?, conversationId? }): Promise<Done>   // rpc report_member
```

- **A block works both ways and is never revealed.** From the moment she blocks, the two do not
  exist for each other: map, profile sheet, connection state (`none`), requests, inbox, the chat and
  its live events, in both directions. Pending requests between them are withdrawn (gone on both
  sides; after an unblock either may ask afresh). A connection stays, and so does its conversation:
  hidden from both inboxes while the block stands, back with its whole history after `unblock`
  (unless the other one blocks her too). The member who was blocked gets the sentences she would get
  for a member who left ("Dieses Gespräch ist gerade nicht verfügbar.", "Dieses Mitglied ist gerade
  nicht zu erreichen."), no event, no row. Blocking somebody who blocked her first works (refusing
  would tell her). After `block`/`unblock` reload the map and the inbox; her own other devices get
  `inbox.changed` for that member (`none` on a block, the state now on an unblock).
- **A report goes to the organizer only.** Reasons are keys (`REPORT_REASONS`), worded by
  `REPORT_REASON_LABELS`: `belaestigung` Belästigung, `spam` Spam oder Werbung, `unangemessen`
  Unangemessene Inhalte, `fake` Falsches Profil, `sonstiges` Etwas anderes. `note` is optional
  (trimmed, ≤ 1000, `REPORT_NOTE_MAX`; blank is none); `conversationId` attaches their conversation
  when reported from the chat (also after blocking her). She cannot read a report back and the
  reported member never learns of it. At most 5 in 24 hours (`REPORTS_PER_DAY`). Offer to block
  afterwards (#20). The organizer's queue is `admin_reports()` (M5 builds the screen).

`translateSafetyError(message)`, by key:

| Key | Sentence |
|---|---|
| `block_self` | Dich selbst kannst du nicht blockieren. |
| `block_member_unavailable` | Dieses Mitglied gibt es nicht mehr. |
| `report_self` | Dich selbst kannst du nicht melden. |
| `report_reason_invalid` | Bitte wähle einen Grund aus. |
| `report_note_too_long` | Deine Nachricht an die Organisatorin darf höchstens 1000 Zeichen lang sein. |
| `report_member_unavailable` | Dieses Mitglied gibt es nicht mehr. |
| `report_conversation_invalid` | Das Gespräch konnte nicht angehängt werden. Bitte versuch es noch einmal. |
| `report_rate_limited` | Du hast in den letzten 24 Stunden schon 5 Meldungen geschickt. Wenn es dringend ist, wende dich bitte direkt an die Organisatorin. |

## `createAdmin(client)` — the Orga tab (M5; #23–#26)

Every call is a database function that refuses anybody but an admin who is not banned ("Das kann nur
die Orga.") and that **needs no profile of hers**: the owner's own admin account never completes one
(it stays invisible to members) and uses all of it. Admins **cannot read chats**, not even reported
ones; nothing here returns a message. Every change is logged by the database (the Protokoll); reading
is not. Admin and host are set server-side only (root `README.md`), there is no "make Orga" here.

```ts
const admin = createAdmin(useBackend()!)

myRole(): Promise<Loaded<{ isAdmin, isHost }>>        // anyone signed in: the 4th tab, the host's powers
overview(): Promise<Loaded<Overview>>                 // membersComplete, membersNewThisWeek, membersIncomplete,
                                                      // membersBanned, reportsOpen, invitesActive,
                                                      // birthdaysToday, birthdaysThisWeek (next 6 days), nextWeekend
birthdays(from, to): Promise<Loaded<Birthday[]>>      // ISO, ≤ 1 year, across a new year; soonest first
weekends(): Promise<Loaded<AdminWeekend[]>>           // upcoming (soonest first), past (newest first), retired
saveWeekend({ id?, volume?, title?, startsOn, endsOn, location, isActive }): Promise<Loaded<string>>  // → id
                                                      // volume XOR title (both → admin_weekend_volume_or_title)
weekendDeleteImpact(id): Promise<Loaded<{ volume, inviteCodes, members, isActive }>>  // what a delete takes
deleteWeekend(id): Promise<Done>      // retired weekends only; codes + links go, the Volume is free again
weekendAttendees(weekendId): Promise<Loaded<Attendee[]>>
invites(): Promise<Loaded<Invite[]>>                  // active first; state active | used_up | expired | revoked
invite(id): Promise<Loaded<InviteDetail>>             // + joined: [{ memberId, name, email, joinedAt, … }],
                                                      //   redeemed: the same, joinedAt = when she redeemed it
createInvite({ label?, maxUses, expiresAt?, weekendId?, code? }): Promise<Loaded<{ id, code }>>
revokeInvite(id): Promise<Done>                       // idempotent; signup refuses it like an expired one
members({ search?, filter? }): Promise<Loaded<AdminMemberRow[]>>  // filter all | incomplete | admin | banned
member(id): Promise<Loaded<AdminMember>>              // account, profile (birthDate, age, weekends), ban, reports
addMemberWeekend(memberId, weekendId): Promise<Done>  // an active weekend; idempotent; logged
removeMemberWeekend(memberId, weekendId): Promise<Done> // her last one may go; idempotent; logged
ban(memberId, reason?): Promise<Done>                 // "Sperren"; idempotent
unban(memberId): Promise<Done>
reports({ includeResolved? }): Promise<Loaded<AdminReport[]>>     // open ones newest first
report(id): Promise<Loaded<AdminReportDetail>>        // reason, note, fromChat (never the chat), both members
resolveReport(id): Promise<Done>                      // idempotent
logEntries({ limit = 50, before? }): Promise<Loaded<LogEntry[]>>  // the Protokoll, newest first
```

- **Birthdays.** `Birthday = { memberId, name, avatarUrl, city, birthDate, birthday, turning }`:
  `birthday` is the day inside the range (29 February on the 28th in a common year), `turning` the
  age she becomes. Complete members who are not banned. Admins are the only ones who read dates.
- **Members.** `all` is everyone not banned; `incomplete` members (not admins) still in the wizard —
  an admin without a profile is not "stuck"; `admin`; `banned`. The search matches name, address and
  city. `AdminMember.missing` lists what the wizard still lacks (`complete_profile`'s keys). `hidden`
  (rows and the member) marks an admin who hid her profile from members ("verborgen").
- **Invite codes.** Without `code` a weekend's code is its Volume (`VOLUME3`, `VOLUME3-2` when taken), else the database makes a readable one from
  the label and the year (`STILLE26`); with one it is upper-cased and must
  be 4–32 of A–Z, 0–9 and `-`, and free. A revoked code is refused at signup (the form's pre-flight
  calls it unknown). Codes stay unreadable to members (no grant on the table). The QR on a handout
  is `inviteLink(code, origin)` → `${origin}/sign-in?code=CODE`. A code with a weekend gives that
  weekend to whoever signs up with it or redeems it; one without (the Orga's own) gives none and
  cannot be redeemed. `AdminMember.weekends` are `{ id, title, startsOn, endsOn, isActive }`, newest
  first; the sign-in screen reads it back with
  `inviteCodeFromQuery(route.query)` and prefills the signup step's invite field.
- **Ban.** `ban(id, reason?)`: locked (nothing deleted), invisible to everyone at once, her old token
  refused on every request ("Dein Konto ist gesperrt. …"), GoTrue refuses her refresh and her next
  code (`translateAuthError` → the same sentence), her address may not sign up again. Not herself,
  not the host, not the last admin. `unban` reverses it all.
- **Reports.** `fromChat` says whether it came from a chat; the chat itself stays private (the
  admin is no party to it). `reporter` is null once the reporter deleted her account.
- **Protokoll.** `LogEntry = { id, at, actorId, actorName, action, targetId, targetLabel, detail }`;
  `action` one of `LOG_ACTIONS` (`weekend_created`, `weekend_updated`, `weekend_retired`,
  `weekend_restored`, `invite_created`, `invite_revoked`, `member_banned`, `member_unbanned`,
  `report_resolved`, `profile_hidden`, `profile_shown`: an admin hid or showed her own profile, target
  herself; `member_weekend_added`, `member_weekend_removed`: target the member, `detail.weekend_id` and
  `detail.weekend_title`); `option_added`, `option_renamed` (`detail.from`), `options_reordered` (no target;
  one line while the same admin keeps ordering the same list), `option_retired` (`detail.members`),
  `option_restored`: target the option, `detail.kind`; `mail_fallback`, `mail_failed`: written by the sign-in mail hook
  (`mail_trouble_report`, service role), no actor (`actorName` null), target the recipient's account id when known, no label,
  `detail.attempts` = [{ provider, status, reason }] (`mailAttempts(detail)`), never the code or the address; `admin.mailStatus()`
  = `{ fallbackToday, failedToday }` for the Orga's home; `actorName` is her name, or her address when she has none; `targetLabel` the
  weekend's title, the code or the member's name as it was. Page with `before: last.at`.

`translateAdminError(message)` (`ADMIN_ERROR_KEYS`), by key:

| Key | Sentence |
|---|---|
| `admin_only` | Das kann nur die Orga. |
| `admin_range_invalid` | Bitte wähle einen Zeitraum von höchstens einem Jahr. |
| `admin_filter_invalid` | Diese Auswahl gibt es nicht. |
| `admin_weekend_location_invalid` | Der Ort braucht 2 bis 80 Zeichen. |
| `admin_weekend_dates_invalid` | Das Wochenende kann nicht vor seinem Beginn enden. |
| `admin_weekend_volume_invalid` | Die Volume-Nummer muss 1 oder größer sein. |
| `admin_weekend_volume_taken` | Diese Volume-Nummer hat schon ein anderes Wochenende. Bitte wähle eine andere. |
| `admin_weekend_title_invalid` | Der Titel braucht 2 bis 40 Zeichen. |
| `admin_weekend_volume_or_title` | Ein Wochenende hat entweder eine Volume-Nummer oder einen eigenen Titel. |
| `admin_weekend_unavailable` | Dieses Wochenende gibt es nicht mehr. |
| `admin_invite_label_too_long` | Die Bezeichnung darf höchstens 80 Zeichen lang sein. |
| `admin_invite_max_uses_invalid` | Ein Code gilt für 1 bis 1000 Anmeldungen. |
| `admin_invite_expiry_past` | Das Ablaufdatum muss in der Zukunft liegen. |
| `admin_invite_code_invalid` | Ein Code hat 4 bis 32 Zeichen: Buchstaben, Ziffern und Bindestriche. |
| `admin_invite_code_taken` | Diesen Code gibt es schon. Bitte wähle einen anderen. |
| `admin_invite_unavailable` | Diesen Einladungscode gibt es nicht mehr. |
| `admin_member_unavailable` | Dieses Mitglied gibt es nicht mehr. |
| `admin_ban_self` | Du kannst dich nicht selbst sperren. |
| `admin_ban_host` | Die Gastgeberin kann nicht gesperrt werden. |
| `admin_ban_last_admin` | Die letzte Organisatorin kann nicht gesperrt werden. |
| `admin_ban_reason_too_long` | Der Grund darf höchstens 500 Zeichen lang sein. |
| `admin_report_unavailable` | Diese Meldung gibt es nicht mehr. |

## `createAccount(client)` — delete her account, export her data (#21), hide an admin's profile

```ts
const account = createAccount(useBackend()!)

deleteAccount(): Promise<Done>                     // photo (Storage API) → rpc delete_my_account → local sign-out
exportData(): Promise<Loaded<ExportFile>>          // rpc export_my_data → { data, json, filename, mimeType }
getHidden(): Promise<Loaded<boolean>>               // her own accounts.hidden (false for every member)
setHidden(hidden: boolean): Promise<Loaded<boolean>> // rpc set_profile_hidden → the flag as stored
```

- **Hiding** (admins only, never the host; Einstellungen "Für Mitglieder sichtbar"): hidden, she reads to
  members like an unfinished profile (no map, no sheet, no request to her) and asks nobody herself
  (`connection_requester_hidden`); her conversations and pending requests stay. `getOwnProfile()`
  carries it as `isHidden` for Mein Profil's line.

- **Deleting** is for good. Her photo goes first, through the Storage API (everything in
  `avatars/{id}/`): Supabase refuses to delete storage objects in SQL (`storage.protect_delete`), and a
  row deleted that way would leave the file behind. Then `delete_my_account()` deletes her auth user,
  and with it her account, profile, books, weekends, connections and requests, blocks (hers and
  against her), phone, notification settings and reports about her; reports she made stay for the
  organizer, from nobody. Her messages stay with the members she wrote to, anonymised (see
  `createChat`, "A member who left"). Then this device signs out locally (`SIGNED_OUT`). Refused for
  the last admin (`account_last_admin`); then only the photo is gone, and the profile no longer points
  at it.
- **Exporting** returns one JSON document of her own rows (format `trappist-export-1`): `account`
  (id, email, role, is_host, hidden, created_at, terms_accepted_at, invite `{ code, label }`), `profile` (every field),
  `books`, `weekends` (by title and dates), `connections` (`member_id`, `member_name`, `state`:
  `requested | incoming | connected | declined`, `requested_by_me`, dates), `conversations` (with
  `member_id`/`member_name`, null when she left, and every message `{ from_me, kind, body, created_at,
  read_at }`), `phone`, `blocks`, `notification_prefs`. Never another member's private data: a number
  another member shared with her is `body: null`, no reports, no addresses; a request of hers that was
  declined reads `requested`, as everywhere. There is no mail yet, so the app offers it as a download:
  `new Blob([file.json], { type: file.mimeType })` saved as `file.filename`
  (`bookretreats-daten-YYYY-MM-DD.json`, the day in Germany; `exportFilename(date)`).

`translateAccountError(message)`: `account_last_admin` → "Du bist die einzige Organisatorin. Mach
zuerst eine andere zur Admin, dann kannst du dein Konto löschen."; `admin_only` → "Ausblenden kann sich
nur die Orga."; `host_cannot_hide` → "Als Gastgeberin bleibst du für alle sichtbar: Mitglieder müssen dich
erreichen können."; everything else is the profile layer's sentence.

## `createNotificationPrefs(client)` — notification toggles (#21)

```ts
const prefs = createNotificationPrefs(useBackend()!)

get(): Promise<Loaded<NotificationPrefs>>          // { requests, messages, accepts, updatedAt }
set({ requests?, messages?, accepts? }): Promise<Loaded<NotificationPrefs>>   // only what is given changes
```

All on until she turns one off (`updatedAt` null while she never did). Labels in order
(`NOTIFICATION_LABELS`): `requests` Neue Anfragen, `messages` Neue Nachrichten, `accepts` Angenommene
Anfragen. Private to her: no member and no admin reads them; Web Push (#18) asks the table before it
sends.

## `createMatching(client)` — „Was euch verbindet“, suggestions, the opt-out

```ts
const matching = createMatching(useBackend()!)

sharedWith(memberId): Promise<Loaded<Reason[] | null>>   // the sheet's tile, the request cards
suggestions(): Promise<Loaded<Suggestion[]>>             // ≤ 6 × { memberId, reasons }, best first
getInSuggestions(): Promise<Loaded<boolean>>             // „In Vorschlägen erscheinen“ (Einstellungen)
setInSuggestions(on): Promise<Loaded<boolean>>
```

The database compares the two members (`shared_with()`, `member_suggestions()`,
`20270202120000_matching.sql`; docs/matching/decision.md) and sends **reasons as data**, strongest
first: at most four plus at most one `spark` (Gesprächsstoff) at the end. Kinds (`Reason`): `book`,
`weekend` (all shared, newest first), `dislike`, `sub`, `city`, `author` (the same author with other
books — how „Pride and Prejudice“ meets „Stolz und Vorurteil“), `near` (km in steps of 5), `sub_love`,
`genre`, `screen`, `hobby`, `language`, `drink`, `emoji`, `spark`. Titles come in her own spelling
and are compared folded (case, punctuation, articles, umlauts). `app/copy/matching.ts` turns them into
sentences (`reasonSentence`, `reasonLines`); `reasonBook(reason)` names the book for a cover.

`sharedWith` is `[]` when they share nothing yet („Noch nicht viel …“) and `null` when there is nothing
to say about her at all: herself, a member she cannot see, or the host (either side) — show no tile.
Suggestions leave out the host, anybody she is connected with or has an open request with either way,
anybody she declined, and anybody who switched „In Vorschlägen erscheinen“ off; a member with nothing
but Gesprächsstoff is not suggested. No score, age, date of birth, handle or phone ever arrives here.
Off, she still gets her own suggestions and still sees reasons on sheets; the flag is in her export.

## `createPush(client, { publicKey, platform, storage, memberId })` — push on this device (#18)

```ts
const push = createPush(useBackend()!, {
  publicKey: config.public.vapidPublicKey,   // empty → 'unconfigured', nothing shown
  platform: browserPushPlatform(),           // tests pass a stand-in (tests/support/push.ts)
  storage: window.localStorage,              // remembers per member that she switched it on here
  memberId,
})

state(): Promise<PushState>            // 'unconfigured' | 'install' | 'unsupported' | 'blocked' | 'off' | 'on'; asks nothing
enable(): Promise<Loaded<PushState>>   // only from a tap: asks, subscribes (VAPID key), save_push_subscription
disable(): Promise<Loaded<PushState>>  // delete_push_subscription + the browser's unsubscribe()
signOut(): Promise<void>               // the same before the session goes; never fails the sign-out
                                       // (deleting the account signs out too: the rows went with it, the browser forgets)
resync(): Promise<PushState>           // every start: confirm, renew a dropped subscription, forget an old address
```

`install` is an iPhone or iPad outside the home-screen app (`isIos`, `isStandalone`): Safari has push only
there. `blocked` is the browser's "denied"; only its settings undo it. A "no" to the question is `blocked`,
not an error. The device is one row per endpoint: another member switching it on on the same browser takes
it over. The notifications themselves (copy, tags, where a tap leads) are the push function's
(`supabase/functions/push/payload.ts`) and the service worker's (`public/push-sw.js`).

## `initialsAvatar(name)`

`{ initials: 'IT' }`: the first and the last initial, uppercased, from a name or nothing. Layout C has no
coloured faces (the owner), so there is no fill to pick from the id; the letters are the whole rule.

## `searchCities(query, fetchImpl?, { limit = 8, signal, geoapifyKey, onFailure, onProvider }?)`

Resolves to `Loaded<City[]>`, `City = { name, region, lat, lng }`; pass the picked `City` straight to
`saveAboutYou`. Under two characters it does not ask; an aborted request (pass the `AbortController`
signal while typing) resolves to `[]`; nothing answering → "Die Ortssuche antwortet gerade nicht. Bitte
versuch es gleich noch einmal." The contract stays when the implementation behind it changes (a table
of our own places is plan B).

- **Geoapify** (with `geoapifyKey`, the app's `NUXT_PUBLIC_GEOAPIFY_KEY`): the autocomplete,
  `text=…&type=city&filter=countrycode:de&lang=de&format=json&limit=…&apiKey=…`. Answers in tens of
  milliseconds. `region` is the **state** ("Niedersachsen"); two places of one name in one state also
  get their county ("Landkreis Coburg, Bayern"); a city that is its own state (Berlin) has none. Same
  place twice → once. `parseGeoapify(body)` is exported for its tests.
- **Photon** (`https://photon.komoot.io/api/`) only without a key (dev, CI). With a key, a failing
  Geoapify (an error, a refused key, 429 at the daily limit) is **not** handed to Photon: the search
  reports itself unavailable and `onFailure(reason)` is called (the store logs it in dev). Owner's
  decision (#47): production names one place-search provider in its privacy policy. Germany's bounding box, `osm_tag` filter for `place:city|town|village`, then only
  `countrycode = DE`, deduplicated by name + region; `region` like "Landkreis Stade, Niedersachsen".
  Slow (seconds), but dev and CI work without a key.
- `onProvider('geoapify' | 'photon')` names who answered: both ask to be credited under the results
  ("Ortssuche: © Geoapify · © OpenStreetMap", or "© Photon").

## The wizard on the device: `checks.ts`, `draft.ts`, `saveQueue.ts`

The wizard never waits on the network (owner's decision); these three make that safe.

- **`checks.ts`** — `checkAbout`, `checkGenres`, `checkBooks`, `checkBio`: the database's rules (name
  2–40, a date of birth that makes her 18–99 today, known distinct genres (any number), "Andere" with ≤ 40 characters,
  book lengths, bio ≤ 300) with the database's own sentences, by field. What is merely missing (an
  empty required field) is left to the screens. The database still enforces all of it.
- **`draft.ts`** — her answers per step (`about`, `weekends-genre`, `top`, `hate`, `bio`) as the form
  holds them, in localStorage under `trappist.wizardDraft.<user id>`, plus `passed`, the furthest step
  she moved past on this device. `formValues(step, profile, draft)`: the draft wins over the stored
  profile. `mergedFacts(profile, draft)` feeds `resumeStep`, so the wizard resumes from the device
  too. Each change takes a new `rev`; `confirmSection(draft, step, rev)` drops a section once the
  write made from that revision is confirmed (a newer one stays).
- **`saveQueue.ts`** — `createSaveQueue({ run, storage, storageKey, onChange, onDone, onRefused })`.
  Jobs are sent in order, one at a time. A send that finds no connection (`isRetryable(saved)` in
  `profile.ts`: offline, session expired, an unexplained error) stays first in line and is retried
  after 1 s, 2 s, 4 s … at most 30 s; `kick()` (online, `visibilitychange`, `pagehide`) retries at
  once. No connection is waited out however long it takes; an unexplained error (or a send that
  throws) is tried five times, then handed back like a refusal. A refusal (a rule the device did not catch) leaves the line and is kept, with its sentence and
  field, until the step is sent again. A newer job under the same key replaces one still waiting. The
  line is in localStorage (`trappist.saveQueue.<user id>`) after every change, so a reload or a killed
  app sends it later; every queued write replaces what it touches, so sending one twice is harmless.
  `drain()` resolves `empty` once everything went, or `waiting` as soon as a send fails for want of a
  connection.

The wizard's jobs (`app/stores/wizard.ts`): one write per step (`saveAboutYou`; `setGenres` (her
weekends are never sent); `setBooks`; `setBio`; the photo as a JPEG data URL → `uploadAvatar`, or `removeAvatar`)
and one `passStep(step)` per step left. Leaving the last step is the only wait: `drain()`, then
`completeProfile()`, then `getOwnProfile()`.

## `createOptions(client)` — the genres, drinks and hobbies (owner's test round 2)

```ts
const options = createOptions(useBackend()!)

list(): Promise<Loaded<ProfileOption[]>>          // everyone signed in: every option, retired ones too
adminList(): Promise<Loaded<AdminOption[]>>       // the Orga: + members (how many profiles have it)
add(kind, label): Promise<Loaded<string>>         // the Orga: at the end of its list; resolves to its id
rename(id, label): Promise<Done>
move(id, -1 | 1): Promise<Done>                   // one place among the offered ones of its kind
retire(id): Promise<Done>                         // no longer offered; stays on the profiles that have it
restore(id): Promise<Done>                        // offered again, at the end
```

`ProfileOption = { id, kind: 'genre' | 'drink' | 'hobby', key, label, position, retired }`. The lists
live in `profile_options` (`20270217120000_profile_options.sql`), seeded with the keys, labels and order
the app had (the genres: Literarische Fiktion, Klassiker, Krimi & Thriller, Fantasy & Science-Fiction,
Romance, Historischer Roman, Sachbuch, Biografie & Memoir, Lyrik, Young Adult). A key is made from the
first label (`Märchen & Sagen` → `maerchen-sagen`), never changes and is never given twice; profiles
store keys. `andere` is no option: always offered, last, with her own word.

What a member may store: a key she adds must be offered; one she already has may stay after the Orga
retired it (the database refuses otherwise with the old constraint names, so the sentences are the same:
"Bitte wähle Genres aus der Liste." …). Matching compares keys, so a retired option keeps counting.

Pure helpers for the screens: `offeredOptions(options, kind)`, `choiceOptions(options, kind, picked)`
(the offered ones, then the retired ones she has), `optionNames(options, kind, keys, other, otherLabel)`,
`optionLabel`, `moveOption`, `tidyLabel`, `readCachedOptions` / `writeCachedOptions`
(`trappist.profileOptions`). The options store lays the lists into `app/copy/options.ts`, which
`genreNames`, `drinkNames`, `hobbyNames` and the matching sentences read.

`translateOptionError(message)` (`OPTION_ERROR_KEYS`), else the Orga's sentence:

| Key | Sentence |
|---|---|
| `option_label_missing` | Bitte gib eine Bezeichnung ein. |
| `option_label_too_long` | Die Bezeichnung darf höchstens 40 Zeichen lang sein. |
| `option_label_taken` | Das gibt es in dieser Liste schon. |
| `option_not_found` | Das gibt es nicht mehr. Lade die Liste neu. |
| `option_retired` | Das ist entfernt und hat keinen Platz in der Liste. |
| `option_kind_unknown` | Diese Liste gibt es nicht. |
| `option_step_invalid` | Das geht nur um einen Platz. |

## Tests

`web/tests/profile.test.ts` (every call against the stack), `profile-rules.test.ts` (resume rule,
initials, every German sentence, what is retried), `cities.test.ts` (stub `fetch` for Geoapify,
no fallback with a key, and Photon without one; `GEOAPIFY_KEY=…` adds one call to the real Geoapify, `PHOTON_LIVE=1` one to the
real Photon), `save-queue.test.ts` (order, retry and backoff, a reload, refusals; fake clock),
`draft.test.ts` (the draft and the device's checks), `privacy.test.ts` (what members see of each
other, the gate), `members.test.ts` (the map and the sheet through the gate), `connections.test.ts`
(ask, answer, decline unseen, withdraw, the limit), `connection-rules.test.ts` (every sentence),
`inbox.test.ts` (rows, previews, unread, requests both ways, `conversationWith`), `chat.test.ts`
(send once per `clientId`, refusals, the limit, a third member, paging and catch-up, phone sharing),
`safety.test.ts` (both sides of a block, its end, a report nobody but the organizer reads, the
limit), `account.test.ts` (deleting with a photo, the other side's departed conversation, the export
file), `notifications.test.ts` (the toggles), `matching.test.ts` (reasons from both sides, suggestions, the opt-out) and `matching-copy.test.ts` (a sentence for every kind of reason), `realtime.test.ts` (a real round trip: one member sends, the other's channel has `message.new` within
seconds; reads, accepts, a refused join, a resync after a drop) and `chat-rules.test.ts` (every
sentence), `admin.test.ts` (the Orga tab as an admin without a profile, a member refused, the host's
conversation) and `ban.test.ts` (a ban through the real stack: her old token refused by the
pre-request guard, GoTrue refusing her refresh and code, her address refused at signup, an unban).
The global setup sweeps this run's fixtures (`TEST_DOMAIN`) and any test domain's that are older than
six hours (`STALE_AFTER`), so a crashed run never piles up on the shared stack. `tests/support/conversation.ts` connects two members and returns their conversation. The fixture `completeMember(member)` in `tests/support/member.ts` walks the required wizard through this layer.

Local stack, one trap: `supabase db reset` from a worktree without the main checkout's pinned
versions (`supabase/.temp/{storage,postgres,gotrue,rest}-version`, `storage-migration`; gitignored)
migrates the storage schema past what the running storage container understands, and every upload
then fails with `database error, code: 42P10`. Copy those files from the main checkout's
`supabase/.temp/` before resetting; a reset from there repairs it.
