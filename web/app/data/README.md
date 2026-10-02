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
| `members.ts` | `createMembers(client)`: the map's markers and one member's profile sheet. |
| `connections.ts` | `createConnections(client)`: connect requests (ask, answer, withdraw, state), `translateConnectionError`. |
| `cities.ts` | `searchCities(query, fetchImpl?, opts)`: city search, Geoapify with Photon as fallback. |
| `checks.ts` | The database's rules, checked on the device before the wizard queues a write. |
| `draft.ts` | The wizard's draft on the device: per-step answers until the database confirms them. |
| `saveQueue.ts` | `createSaveQueue`: ordered background writes with retry, backoff, persistence. |
| `initialsAvatar.ts` | `initialsAvatar(userId, name)`: the no-photo fallback. |
| `result.ts` | `Loaded<T>`: `{ data, error: null } \| { data: null, error }`. |

## `createProfile(client)` — the signed-in member's own profile

Writes resolve to `Saved = { error: string | null; field: ProfileField | null }`: `error` is the
German sentence to show, `field` the input it belongs under (`name`, `birthYear`, `city`, `genres`,
`genreOther`, `bio`, `books`, `weekends`, `avatar`), or `null` for a banner over the form. Nothing
throws for something a member can cause.

```ts
const profile = createProfile(useBackend()!)

getOwnProfile(): Promise<Loaded<OwnProfile>>        // fields, topBooks/hateBooks, weekendIds,
                                                    // avatarUrl, wizardStep, completedAt, isComplete
listActiveWeekends(): Promise<Loaded<Weekend[]>>    // { id, title, startsOn, endsOn, location }, newest first
saveAboutYou({ name, birthYear, city }): Promise<Saved>   // city: Place = { name, lat, lng } (a City fits)
setName(name): Promise<Saved>
setWeekends(ids: string[]): Promise<Saved>          // replaces the selection atomically
setGenres(genres: Genre[], other?: string): Promise<Saved> // 1–3 distinct keys, order kept;
                                                    // `other` only kept with 'andere' among them
setBooks(kind: 'top' | 'hate', items: BookInput[]): Promise<Saved>  // ≤ 3, in order, atomically
setBio(bio: string | null): Promise<Saved>          // blank or null removes it
passStep(step: PassableStep): Promise<Saved>        // she left this step forwards (saved or skipped)
uploadAvatar(photo: Blob): Promise<Loaded<{ path, url }>>  // JPEG/WebP ≤ 2 MB → {user_id}/avatar.jpg
removeAvatar(): Promise<Saved>                      // object and avatar_path both gone
completeProfile(): Promise<Completion>              // { completedAt } or { error, missing: MissingField[] }
```

Pure, no client needed: `resumeStep(profile)`, `stepIsFilled(step, profile)`, `ageFrom(birthYear)`,
`birthYearRange()` (`{ earliest, latest }` for the picker), `explainProfileError(message)` /
`translateProfileError(message)`, `parseMissing(message)`, `avatarPublicUrl(client, path, version?)`
(`members.ts` uses it for other members' photos), and the constants `WIZARD_STEPS`, `GENRES`, `GENRES_MAX`,
`BIO_MAX`, `GENRE_OTHER_MAX`, `BOOK_TITLE_MAX`, `BOOK_AUTHOR_MAX`, `BOOKS_PER_LIST`,
`NAME_MIN`/`NAME_MAX` for counters and `maxlength`.

### What the database does for you

- **Pin.** `saveAboutYou` sends the city *centre* from the search. The database stores a random point
  within ~2 km instead (rounded to 6 decimals) and never the centre. Saving back the stored place from
  `getOwnProfile` unchanged keeps the pin; any other point is jittered afresh. Outside Germany is
  refused (`field: 'city'`).
- **Age.** The birth year must make her 18–99 *this year*, judged when it is written.
- **Genres.** One to three distinct keys from `GENRES` (`GENRES_MAX` = 3); `OwnProfile.genres` is `[]`
  until she has chosen. Refused with `field: 'genres'`: none or four ("Bitte wähle ein bis drei Genres
  aus."), a repeat ("Jedes Genre kannst du nur einmal wählen."), an unknown key ("Bitte wähle Genres
  aus der Liste."). On a complete profile an empty list is the minimum rule below instead.
- **Text.** Trimmed; blank is absent. Choosing genres without `andere` drops `genreOther`.
- **Completion.** `completed_at` is set by `completeProfile()` only — the update grant does not
  include it. Required: name, birth year, city, ≥ 1 genre (+ own wording for `andere`), ≥ 1 weekend,
  ≥ 1 top book. Photo, disliked books and bio are optional. Refused with e.g. "Für dein Profil
  fehlt noch: Geburtsjahr und mindestens ein Lieblingsbuch." and `missing: ['birth_year', 'top_books']`.
- **Gate.** Until complete, a member reads only her own profile, books and weekend links; once
  complete she reads every *complete* member. Incomplete profiles are invisible to everyone but their
  owner. Admins read everything. The navigation gate (#5) sits on top of this, not instead of it.

### Editing a complete profile (decided)

A complete profile stays complete. The same setters serve the profile tab, and they refuse to drop
below the minimum instead of quietly locking her out of the map again: emptying name/birth year/city/
genres → "Name, Geburtsjahr, Wohnort und Genres gehören zu deinem Profil …", `setBooks('top', [])` →
"Mindestens ein Lieblingsbuch gehört zu deinem Profil.", `setWeekends([])` → "Mindestens ein
Wochenende gehört zu deinem Profil." Direct table writes around the RPCs are refused too (deferred
checks at commit). Swapping for other values is always fine.

### Weekends

`setWeekends(ids)` replaces her selection among the **active** weekends; every id must be active
(else `field: 'weekends'`, nothing changes). Links to weekends retired after she picked them are kept
(the picker never offers them, so she cannot mean to remove them) and count towards the minimum;
they appear in `weekendIds` but not in `listActiveWeekends()`.

### Resuming the wizard (`resumeStep`)

Steps: `about` → `photo` → `weekends-genre` → `top` → `hate` → `bio` → `done`. `photo`, `hate`, `bio`
are optional. `profiles.wizard_step` records the **furthest step she has moved past**, saved or
skipped; the screens call `passStep(step)` when she leaves a step forwards ("Weiter" or
"Überspringen"). The database never lets it move backwards.

`resumeStep(profile)` returns:
1. `done` if the profile is complete;
2. otherwise the first step that is **not passed yet**, or **required and not filled** (so a skipped
   photo is not asked again, an emptied required step is);
3. `bio` if everything is passed and filled but completion never ran — the wizard calls
   `completeProfile()` when she leaves `bio`, then shows `done`.

### Photo

`uploadAvatar(blob)`: the screen crops square and resizes to ≤ 1024 px first; the bucket takes JPEG
or WebP up to 2 MB (storage refuses others: "Bitte wähle ein Foto im Format JPEG oder WebP." / "Das
Foto ist zu groß. Es darf höchstens 2 MB haben."). Always stored at `{user_id}/avatar.jpg`, replacing
the previous one. `avatarUrl` is the public URL plus `?v=<updated_at>`, so a replaced photo is not
served from a cache. Without a photo, `initialsAvatar(userId, name)` gives `{ initials, fill }`.

## `createMembers(client)` — other members, on the map and in the sheet

Who may see whom is one rule in the database, `member_visible(id)`: both profiles complete (blocks,
#19, join there and nowhere else; the gate policies on `profiles`, `books`, `profile_weekends` use it
too). An admin is no exception here: the map is the members' view, not an admin view.

```ts
const members = createMembers(useBackend()!)

listMapMembers(): Promise<Loaded<MapMember[]>>        // one call (rpc map_members), sorted by name
getMemberProfile(id): Promise<Loaded<MemberProfile>>  // rpc member_profile; MEMBER_UNAVAILABLE if not visible
```

- **`MapMember`** `{ id, name, age, city, lat, lng, avatarUrl, weekendIds, isMe }`: every member she
  may see, **herself included** (`isMe: true`, exactly one). `lat`/`lng` are the stored jittered pin.
  `weekendIds` are all her links, retired weekends too: the weekend filter offers active weekends
  (`listActiveWeekends`), so a retired id just matches no chip. `avatarUrl` is versioned like
  `getOwnProfile`'s; null → `initialsAvatar(id, name)`. A member whose own profile is not complete
  gets `[]` — nobody, herself included (the map is locked for her anyway).
- **`MemberProfile`** `{ id, name, age, city, avatarUrl, weekendTitles, genres, genreOther, topBooks,
  hateBooks, bio }`: what the sheet shows (spec 4.3). Never a phone number (there is none) or anything
  from `accounts`, no pin. `weekendTitles` come from the catalogue, newest first, retired weekends
  included. Somebody she may not see (unfinished, unknown, a malformed id; later blocked) reads the
  same: `error: MEMBER_UNAVAILABLE` ("Dieses Profil ist gerade nicht zu sehen.").
- **Into `components/profile/ProfileBody.vue`:** `weekends` ← `weekendTitles`, `genres` ←
  `genreNames(genres, genreOther)` (`app/copy/genres.ts`), `top` ← `topBooks`, `hate` ← `hateBooks`,
  `about` ← `bio`. The sheet's head: `name`, `avatarUrl` (or initials), meta `` `${age} · ${city}` ``
  as on Mein Profil.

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
only the addressee answers, only while pending; only the requester withdraws; **20 requests per
24 hours** per member (`CONNECTION_REQUESTS_PER_DAY`), counted as sent — withdrawing does not give
one back. After a refusal about the pair (already asked, asked by her, connected) call `state()`
again; the button was out of date.

`translateConnectionError(message)`, by key:

| Key | Sentence |
|---|---|
| `connection_self` | Mit dir selbst kannst du dich nicht verbinden. |
| `connection_profile_incomplete` | Verbinden kannst du dich, sobald dein Profil vollständig ist. |
| `connection_member_unavailable` | Dieses Mitglied ist gerade nicht zu erreichen. |
| `connection_already_requested` | Deine Anfrage ist schon unterwegs. |
| `connection_already_connected` | Ihr seid schon verbunden. |
| `connection_incoming_pending` | Sie hat dich schon angefragt. Du kannst ihre Anfrage annehmen. |
| `connection_rate_limited` | Du hast in den letzten 24 Stunden schon 20 Anfragen geschickt. Bitte versuch es später noch einmal. |
| `connection_not_found` | Diese Anfrage gibt es nicht mehr. |
| `connection_not_pending` | Diese Anfrage ist schon beantwortet. |
| `connection_answer_required` | Bitte nimm die Anfrage an oder lehne sie ab. |

Anything else (offline, session expired, unexplained) is `translateProfileError`'s sentence.

## `initialsAvatar(userId, name)`

`{ initials: 'IT', fill: 'avatar3' }`: first and last initial, uppercased; `fill` is one of the six
theme tokens `avatar1`…`avatar6` (`bg-avatar1` … in Tailwind — write the six classes out in a static
map, Tailwind cannot see a built class name). The fill is `AVATAR_FILLS[fnv1a32(id.toLowerCase()) % 6]`,
so it never changes with her name and a native port can compute the same one.

## `searchCities(query, fetchImpl?, { limit = 8, signal, geoapifyKey, onFallback, onProvider }?)`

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
- **Photon** (`https://photon.komoot.io/api/`) without a key, or when Geoapify fails (an error, a
  refused key, 429 at the daily limit). `onFallback(reason)` is called then (the store logs it once in
  dev). Germany's bounding box, `osm_tag` filter for `place:city|town|village`, then only
  `countrycode = DE`, deduplicated by name + region; `region` like "Landkreis Stade, Niedersachsen".
  Slow (seconds), but dev and CI work without a key.
- `onProvider('geoapify' | 'photon')` names who answered: both ask to be credited under the results
  ("Ortssuche: © Geoapify · © OpenStreetMap", or "© Photon").

## The wizard on the device: `checks.ts`, `draft.ts`, `saveQueue.ts`

The wizard never waits on the network (owner's decision); these three make that safe.

- **`checks.ts`** — `checkAbout`, `checkGenres`, `checkBooks`, `checkBio`: the database's rules (name
  2–40, birth year 18–99 this year, one to three known distinct genres, "Andere" with ≤ 40 characters,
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

The wizard's jobs (`app/stores/wizard.ts`): one write per step (`saveAboutYou`; `setWeekends` +
`setGenres`; `setBooks`; `setBio`; the photo as a JPEG data URL → `uploadAvatar`, or `removeAvatar`)
and one `passStep(step)` per step left. Leaving the last step is the only wait: `drain()`, then
`completeProfile()`, then `getOwnProfile()`.

## Genre labels (for the copy module)

| Key | Label |
|---|---|
| `literarische-fiktion` | Literarische Fiktion |
| `klassiker` | Klassiker |
| `krimi-thriller` | Krimi & Thriller |
| `fantasy-sf` | Fantasy & Science-Fiction |
| `romance` | Romance |
| `historischer-roman` | Historischer Roman |
| `sachbuch` | Sachbuch |
| `biografie-memoir` | Biografie & Memoir |
| `lyrik` | Lyrik |
| `young-adult` | Young Adult |
| `andere` | Andere (+ free text, ≤ 40 characters) |

## Tests

`web/tests/profile.test.ts` (every call against the stack), `profile-rules.test.ts` (resume rule,
initials, every German sentence, what is retried), `cities.test.ts` (stub `fetch` for Geoapify, the
fallback and Photon; `GEOAPIFY_KEY=…` adds one call to the real Geoapify, `PHOTON_LIVE=1` one to the
real Photon), `save-queue.test.ts` (order, retry and backoff, a reload, refusals; fake clock),
`draft.test.ts` (the draft and the device's checks), `privacy.test.ts` (what members see of each
other, the gate), `members.test.ts` (the map and the sheet through the gate), `connections.test.ts`
(ask, answer, decline unseen, withdraw, the limit) and `connection-rules.test.ts` (every sentence). The fixture `completeMember(member)` in `tests/support/member.ts` walks the required wizard through this layer.

Local stack, one trap: `supabase db reset` from a worktree without the main checkout's pinned
versions (`supabase/.temp/{storage,postgres,gotrue,rest}-version`, `storage-migration`; gitignored)
migrates the storage schema past what the running storage container understands, and every upload
then fails with `database error, code: 42P10`. Copy those files from the main checkout's
`supabase/.temp/` before resetting; a reset from there repairs it.
