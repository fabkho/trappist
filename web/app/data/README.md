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
| `cities.ts` | `searchCities(query, fetchImpl?)`: city search through Photon. |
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
(for other members' photos on the map later), and the constants `WIZARD_STEPS`, `GENRES`, `GENRES_MAX`,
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

## `initialsAvatar(userId, name)`

`{ initials: 'IT', fill: 'avatar3' }`: first and last initial, uppercased; `fill` is one of the six
theme tokens `avatar1`…`avatar6` (`bg-avatar1` … in Tailwind — write the six classes out in a static
map, Tailwind cannot see a built class name). The fill is `AVATAR_FILLS[fnv1a32(id.toLowerCase()) % 6]`,
so it never changes with her name and a native port can compute the same one.

## `searchCities(query, fetchImpl?, { limit = 8, signal }?)`

Photon (`https://photon.komoot.io/api/`), `lang=de`, Germany's bounding box, `osm_tag` filter for
`place:city|town|village`, then only `countrycode = DE`, deduplicated by name + region. Resolves to
`Loaded<City[]>`, `City = { name, region, lat, lng }` with `region` like "Landkreis Stade,
Niedersachsen" (null for Berlin). Under two characters it does not ask; an aborted request (pass the
`AbortController` signal while typing) resolves to `[]`; Photon down → "Die Ortssuche antwortet gerade
nicht. Bitte versuch es gleich noch einmal." Pass the picked `City` straight to `saveAboutYou`.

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
initials, every German sentence), `cities.test.ts` (stub `fetch`; `PHOTON_LIVE=1` adds one call to
the real Photon), `privacy.test.ts` (what members see of each other, the gate). The fixture
`completeMember(member)` in `tests/support/member.ts` walks the required wizard through this layer.

Local stack, one trap: `supabase db reset` from a worktree without the main checkout's pinned
versions (`supabase/.temp/{storage,postgres,gotrue,rest}-version`, `storage-migration`; gitignored)
migrates the storage schema past what the running storage container understands, and every upload
then fails with `database error, code: 42P10`. Copy those files from the main checkout's
`supabase/.temp/` before resetting; a reset from there repairs it.
