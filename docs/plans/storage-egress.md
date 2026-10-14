# Storage egress: where 7 GB of the free plan's 5 GB came from, and what was changed

Status: **measured and fixed** (2026-10-14, task r10-egress). Owner's report: Supabase's dashboard showed
**7.0 GB cached egress** of the free plan's 5 GB, for ~20–40 members.

Everything below was measured on the shared local stack plus one built app; nothing was read from production
(no keys, no prod request). The numbers are real request counts and real object bytes, not estimates — the
extrapolation to "per month for 30 members" is marked as the model it is.

## 1. Findings in short

1. **A private picture is downloaded again on every look.** A signed URL is minted anew on each call
   (`createSignedUrls` writes a fresh `token`, and with it a fresh `Expires`), so the same photo has a
   different address every fifteen minutes. That defeats both the browser's HTTP cache and a plain
   service-worker `CacheFirst`: measured, a Feed page with 20 photo posts (60 photos, 1600 px, ~420 kB each)
   pulled **25.2 MB of Storage traffic on every single visit** — 26.1 MB with the faces. Nothing was cached at
   all: the app's worker had no runtime caching rules for Storage.
2. **A face was drawn from a 1024 px, ~350 kB picture.** A member's photo is stored at 1024 px (as a 40 px pin,
   a 40 px list avatar and a 72 px profile head; only the viewer needs the big one). Measured: **350 kB per
   face**, 3.4 MB for ten members on one Feed page, twelve times what a 256 px face costs (29.9 kB, measured
   after the fix in WebKit).
3. **The map is *not* a source.** It clusters (measured: 8 clusters + 3 faces for 23 members at the default
   zoom), so a look at the map costs one or two faces, not thirty.
4. **The covers are fine.** A cover's name is a content hash and the Edge Function uploads it with
   `Cache-Control: max-age=31536000`; the browser keeps it for good.
5. **The Edge Functions do not carry the 7 GB.** Both cover/poster proxies answer `Cache-Control: private,
   max-age=86400`, which is a browser cache, not a CDN one; their bodies are 20–60 kB. (Their *origin* egress is
   a separate topic, see §7.)
6. Fixed (four changes, §5): the worker now keys the private objects on their **path** (a re-signed URL of the
   same picture is the same entry), a member's photo gets a **256 px face** that every list draws, the avatar
   gets a **year** of `Cache-Control` (busted by `?v=`), and the Feed's and the chat's photos load lazily.
   Measured after: the **second** look at the same Feed costs **0.03 MB** of network instead of 26.13 MB.

## 2. How it was measured

Two throwaway Playwright probes, both deleted again (they are not part of the suite: they cost minutes and
guard nothing a cheaper test cannot).

- **The state before**: `nuxt dev` (the worker is off in dev, `devOptions.enabled: false`), 10 fixture members
  with real 1024 px avatars, 10 photo posts with three real 1600 px photos each, driven in WebKit at 390×844.
  Every response to `/storage/v1/object/` was counted with its `content-length`.
- **The state after**: the same fixtures against the **built** app (`.output/public`, served statically) so the
  release's worker is in play. A response the worker answered out of its cache is flagged
  (`response.fromServiceWorker()`), so "network bytes" and "bytes seen" are told apart.
- **The object sizes** are the ones the app really produces: `sips` on three real photos at the pipeline's own
  settings (`preparePhoto`: 1600 px, JPEG q0.86 → 250–500 kB, here 440 kB; the crop: 1024 px q0.86 → 143–359 kB,
  here 359 kB). The face is the app's own output, measured on the stored object: 29.9 kB at 256 px.
- The local stack holds only test fixtures (10 kB images), so it cannot be measured as it is; the fixtures were
  given realistically sized objects instead.
- One WebKit probe checked the platform question underneath the fix: can Safari's engine store a cross-origin,
  no-cors ("opaque") image in the worker's Cache API? Yes — two `<img>` loads with two *different* signed URLs
  of one object left **one** cache entry, and both images loaded.

## 3. What loads from Storage, and how

| Where | Bucket | URL | Object | `Cache-Control` of the object | Worker caches it (before → after) |
| --- | --- | --- | --- | --- | --- |
| Map pin, member sheet, Feed/Feed comments, Friends, chat, Orga lists, safety lists | `avatars` | public, `?v=<profile.updated_at>` | 1024 px, 143–359 kB (was) / **256 px, ~30 kB** (the face) + the stored one for the viewer | `max-age=3600` (was) → **`max-age=31536000`** | no → **yes**, a month, full URL as the key (`?v=` busts it) |
| Profile head → viewer (`UiMediaViewer`) | `avatars` | public | 1024 px, ≤ 2 MB | `31536000` | no → **yes** |
| Book covers, screen posters (shelves, book sheet, „Mein Profil“) | `covers` | public, name is a content hash | 400×600 / 600², 20–60 kB | `31536000` (the Edge Function sets it) | no → **yes** |
| Feed photos | `feed-media` | **signed**, 15 min (`FEED_MEDIA_URL_SECONDS`) | 1600 px, ≤ 2 MB, ~420 kB | `3600` | no → **yes**, path as the key, 150 entries, 7 days |
| Chat photos, voice messages | `chat-media` | **signed**, 15 min | 1600 px photo / recording, ≤ 3 MB | `3600` | no → **yes**, same rule |
| Cover/poster suggestions while typing (the palettes) | `covers` (through the Edge Functions `books`/`screens`) | function call, `Cache-Control: private` | 20–60 kB | private | not ours to cache |
| Book covers directly at Open Library, author photos, KLIPY GIFs, map tiles | third parties | — | — | — | outside our egress |

The reading of the app: `avatarPublicUrl` (`data/profile.ts`), `coverPublicUrl`, `feed.mediaUrls` /
`chat.mediaUrls` (the only two signed-URL callers), the `UiCover`/`UiAvatar`/`MemberAvatar` drawing.

## 4. The measured numbers

One Feed page = 20 posts, of which 10 with three photos each (the probe's fixtures), 390×844, WebKit, empty
caches, one signed-in member:

| Look | Storage requests over the network | Bytes over the network |
| --- | --- | --- |
| Before, any look, fresh or not (dev server, no worker) | 41 | **16.03 MB** (avatars 3.42, feed-media 12.61) |
| Before, second look in the same session | 41 | 16.03 MB (every URL is new, nothing is served from anywhere) |
| After, first look on a device (worker installing) | 44 | 13.52 MB (avatars 0.92 with faces in place, feed-media 12.61) |
| After, **second** look | **1** | **0.01 MB** — 43 of 44 from the worker's cache |
| After, third look (Feed + Karte + Friends) | **1** | **0.03 MB** — 54 of 55 from the cache |
| After, a full page (20 posts × 3 photos = 60 photos), first look | 74 | 26.13 MB (feed-media 25.21, avatars 0.92) |
| After, the same full page, second look | 1 | 0.03 MB |

A face: 358.8 kB stored → **29.9 kB** as the 256 px rendition (measured on the object the app itself wrote:
`avatar-256.jpg`, 256×256, in WebKit).

## 5. The changes

1. **The worker keys a signed object on its path** (`web/app/utils/storageCache.ts`, wired in `nuxt.config.ts`):
   two `CacheFirst` rules, one for `/storage/v1/object/sign/(chat-media|feed-media)/` whose cache key drops the
   query (`cacheKeyWillBeUsed`), one for the public `avatars`/`covers` objects which keeps the full URL. Bounded
   (150 private entries / 7 days, 250 public / 30 days, `purgeOnQuotaError`), and only statuses `0` (the opaque
   response of a cross-origin `<img>`) and `200` are kept — never a 404, never a refusal.
   *Both patterns must match from the first character of the URL:* Workbox only routes a cross-origin request
   when the pattern matches the whole address (`RegExpRoute`), so a path-only pattern silently matches nothing —
   which is exactly what the first version of this file did, and the caches stayed empty while every picture was
   fetched again.
2. **A 256 px face next to the stored photo** (`web/app/data/avatarFace.ts`): `uploadAvatar` writes
   `{user_id}/avatar-256.jpg` from the same crop, every list draws it through `MemberAvatar`/`UiAvatar`, and
   `UiAvatar` falls back to the stored photo when it is not there (a private-bucket-free, 404-tolerant fallback:
   a photo from before this change keeps working and only costs one extra 404 request).
   Photos stored before the face existed are **repaired on the member's own phone** once per photo
   (`ensureAvatarFace`, called when her own profile is read): the free plan resizes nothing on the server, and
   the picture is in her browser's cache anyway, so downloading it again costs nothing. Verified in WebKit: a
   member whose photo had no face ends up with a 29.9 kB `avatar-256.jpg` after one visit to `/profil`.
3. **A year of `Cache-Control` on an avatar** (`AVATAR_CACHE_CONTROL`): ~~the path never changes, the URL carries
   `?v=<profiles.updated_at>`~~ — **superseded by §10.1**: the name of the photo is its version. Before, an hour: every
   face on every screen was fetched again every hour of the day.
4. **`loading="lazy"`** on the Feed's tiles and the chat's photos. Measured honestly: **no effect in WebKit
   here** (all 60 photos of a full page were still fetched; the app's shell scrolls the document). Kept because
   it is the right attribute for a list of pictures and Chromium on Android is aggressive about it — the saving
   in this report does not rest on it.

## 6. Estimate for ~30 members

Measured bytes per look, times the number of looks: **the observed 7 GB/month corresponds to about 270 such
Feed looks a month** (7 GB ÷ 26.13 MB), i.e. about nine looks per member, or one every three days — a Feed page
that is looked at again and again is exactly what the numbers describe, and it is the *same* photos every time.

| Source | Per look | Cost with the fix |
| --- | --- | --- |
| Feed photos (signed) | 25.2 MB for 60 photos, **every look** | **once per picture per device**, then the worker's cache (7 days, and every look refreshes the entry, so what she keeps looking at stays free); only newly posted photos cost anything |
| Chat photos and voice messages | same shape, per conversation opened | the same: once per object per device |
| Faces | 0.35 MB each, once per hour that a face is drawn | 0.03 MB each, once per photo per device (a year of `Cache-Control`) |
| Covers | 20–60 kB, already once ever | unchanged |

At the measured 270 Feed looks a month, the same traffic costs **about 0.4 GB a month** instead of 7 GB: the
first look at each picture on each device, and nothing afterwards. The 5 GB allowance of the free plan is not
in reach any more unless the number of photos itself grows.

## 7. What was deliberately not changed

- **A persisted signed-URL cache** (localStorage/sessionStorage, "stable URLs until shortly before expiry"). It
  saves round trips, not bytes: once the worker answers from its cache the bytes never leave the device, whether
  the URL was re-signed or not. It would put signed URLs (a capability for a friends-only picture) on disk for
  no measured gain. Rejected.
- **A longer `Cache-Control` on the private media.** For a signed URL the browser's cache is bypassed anyway (the
  address changes), so a longer TTL only moves bytes between the two quotas (origin ↔ cached egress) — it does
  not reduce the volume. And a deleted picture must not linger on a CDN for longer than it has to. It stays
  `3600`.
- **800 px previews for the Feed's and the chat's photos, with the original only in the viewer.** It would cut
  the *first* look at a picture by about three, and nothing afterwards (the worker's cache already makes the
  repeat free), at the price of a second object per photo, a second signed URL for the viewer, and a fallback
  path for every picture posted before the change. The whole of §6 is already reached without it. Deferred, not
  rejected: it is the next lever if the volume grows.
- **Touching `covers`.** Already immutable and a year long.
- **The Edge Functions' cover/poster proxies.** They answer `private`, so they are origin egress, not the cached
  egress the owner saw. If the palette's cover traffic becomes a cost, the honest fix is to stop proxying
  (covers are public content) — a privacy decision, not this task's.

## 8. Privacy

- The signed URLs stay signed, with the same fifteen minutes. Friends-only media is unchanged.
- The worker's cache of the private objects is keyed on the path, so it is **not** authorization-aware. It is
  therefore emptied when she signs out (`clearMediaCache`, `stores/session.ts`), which is also the moment the
  account-deletion path ends at: a second member on the same phone is never handed the first one's pictures. The
  window in which a device holds a private picture is 7 days at most (`MEDIA_MAX_AGE_SECONDS`), and a picture
  she keeps looking at is refreshed rather than re-downloaded.
- The face objects live in the public `avatars` bucket next to the stored photo, in the same folder, and go with
  it (`removeAvatar`, the account deletion) — no new place where a picture could linger.
- The worker does not touch a single request that is not a Storage object of ours: the map's tiles, KLIPY's
  GIFs, Open Library's photos and the Edge Functions are left alone.

## 9. How to check it after the deploy

1. Supabase → Storage → Egress should fall within a day or two. The public/`covers` traffic stays; the
   `feed-media`/`chat-media` traffic should drop to the first look at each picture on each device.
2. On a phone: DevTools → Application → Cache Storage → `storage-signed-media` and `storage-public-images` grow
   as she scrolls; the Network tab shows the second look at the same Feed as `(ServiceWorker)`.
3. The worker only takes over after her app update (`registerType: 'prompt'`): until she taps
   „Jetzt aktualisieren“, nothing changes for her.
4. `avatar-256.jpg` objects appear in the bucket as members open the app (the repair), and with every new photo.

## 10. Follow-up after the first day live (audit of 2026-10-14, rows 4 and 5)

The first day of 1.25.0 on prod (35 → 102 members) showed two leaks in what §5 shipped. Avatars were 8.5 GB of that day's
10.7 GB egress.

### 10.1 The cache-buster was the profile, not the photo

`?v=<profiles.updated_at>` was meant to version the photo, but `updated_at` is bumped by *any* profile write (wizard steps,
`set_in_suggestions`, handles, bio, genres …). Measured: 94 photos were read under **634 URLs** a day (6.7 each, one member 24),
each a new CDN entry, a new service-worker entry and a new 297 kB download.

Now **the name of the photo is its version**: `uploadAvatar` writes `{user_id}/avatar-<unix ms>.jpg` (`newAvatarPath`) and its
face `{user_id}/avatar-<unix ms>-256.jpg`, points the profile at it, then deletes the earlier pair. `avatarPublicUrl(client, path)`
adds nothing, so a URL changes exactly when the photo does. No migration: `avatar_path` already carries any file name in the
member's own folder, and the RPCs keep returning `updated_at` (nothing reads it for photos any more). Photos stored before keep
`{user_id}/avatar.jpg` (now without `?v=`) until their owner uploads a new one; `healAvatarFace` finds the object from the URL
(`avatarPathOfUrl`), not from a fixed name.

### 10.2 A missing face cost a failed request on every draw

74 of 94 members had no `avatar-256.jpg` yet (the face is made on the owner's own phone), and every mount of such an avatar asked for
it (Storage answers 400 `NoSuchKey`, a DB lookup behind it), then loaded the 297 kB photo: 1,141 failed requests in an evening.

- **Per session memo** (`rememberMissingFace` / `faceToDraw`, `avatarFace.ts`; `UiAvatar` emits `fallback`, `MemberAvatar` remembers):
  a face that failed is not asked for again until the app is reloaded — one 400 per missing face per session, not per mount.
- **One-off backfill** for the owner: `web/scripts/backfill-avatar-faces.mjs` (header: usage, flags, Keychain item
  `trappist-supabase-service-role`). It reads each `profiles.avatar_path`, skips existing faces, downloads the photo, cuts the same face the
  phone cuts (biggest centred square, 256 px, JPEG 86 — with macOS `sips`) and uploads it with a year of `Cache-Control`;
  `--dry-run` first, `--recache-originals` additionally re-uploads each stored photo with the year (the old ones carry one hour).
  Not run from here: it changes prod data.

### 10.3 Estimated effect (avatars, per day, at the audit's traffic)

| | requests | bytes |
|---|---|---|
| Measured, 2026-10-14 | 31.9 k photo requests under 634 URLs | **8.5 GB** |
| Stable URLs only (94 URLs; ÷ 6.7) | ≈ 4.8 k photo requests, the 74 missing faces still fall back to the photo | ≈ **1.3 GB** |
| + backfill (every list draws the ≈ 25 kB face; the photo only in the viewer) | ≈ 4.8 k face requests | ≈ **0.12 GB** |

Estimates from the audit's counts (not measured on prod): the service-worker cache (a month, full URL as the key) lowers the last row further for
members who open the app daily. The failed-face requests (≈ 1 k/day at the evening rate) go to one per face per session.
