# Edge Function diet: 14 k invocations a day → about 6 k (audit row 6, task r10-edge-diet)

Status: **built, not yet measured on production** (2026-10-14). Source: `~/orca/specs/trappist/supabase-audit-2026-10-14.md`
row 6 (function_edge_logs, 24 h): 14,068 invocations (≈ 420 k a month against the Free plan's 500 k), peak 1,743 an
hour; 17,580 boots, all `EarlyDrop`; 1,478 aborted requests; 14.8 k `books_allowed` RPCs.

## 1. Where the invocations came from

| function, call | per day | what it is |
|---|---|---|
| `books` GET `?cover=` | 6,297 | **one invocation per cover** of a suggestion list (up to 8 rows), each with its own `books_allowed` round trip |
| `screens` GET `?poster=` | 2,500 | the same for the posters of Serien & Filme |
| `books` POST | 2,362 | the search (`{q, stream}`), the author search, the pick (`{store}`): one per pause in typing |
| `screens` POST | 792 | search, pick |
| OPTIONS (both) | 1,493 | CORS preflights: the browser keeps a preflight answer for **5 s** when the function names no `Access-Control-Max-Age` |
| `push` | 488 | one per push event, called by the database (`pg_net`): needed |
| `send-auth-email` | 31, `chat-media-sweep` 24 | hook and hourly cron: needed |
| 404 | 26 | a cover host failed or timed out |

Cause of the echo: the function remembers `books_allowed` per token in a module-level `Map`, but the runtime boots a
fresh isolate for nearly every request (`Boot` + `Shutdown (EarlyDrop)`), so that map, and the 10 min answer
cache, almost never hit. Fewer requests is the only lever that works; a cache inside the function is not.

Three quarters of the volume (cover/poster GETs and the preflights in front of them) is the preview images of the
search lists in the profile's book and screen fields. That is where the diet is.

## 2. What was changed

1. **One call per list, not one per cover.** `books` takes `POST {covers: [url, …]}` and `screens` takes
   `POST {posters: [path, …], size?}` (at most 8, distinct, the same host and size checks as the GETs) and answer
   `{covers|posters: [base64 | null, …]}` in the order asked; the answer stops adding images at 1.5 MB. The same
   member check as every other POST (`books_allowed` with her token, once per batch instead of once per cover),
   so no auth rule is loosened. The GETs stay for apps that have not updated yet.
   `app/data/previewImages.ts` collects the asks of one moment (25 ms window; the palette asks the six rows above
   the keyboard first and the rest when the full list arrives, so a search is one or two batches) and falls back to
   one GET per cover when the function answers no batch (a function version from before this one).
2. **Previews stay on the phone.** What came once is kept in the Cache Storage (`search-previews`, 200 entries,
   30 days, keyed by the catalogue address: public art, no member data) and is emptied at sign-out like the signed
   media cache. A cover seen last week costs nothing.
3. **`Access-Control-Max-Age: 86400`** on `books` and `screens`: the browser keeps the preflight of the fixed
   function URL (Chrome up to 2 h, Safari 10 min, Firefox 24 h) instead of 5 s, which cuts most of the 1,493
   OPTIONS. (The preflight of a GET with a changing `?cover=` is keyed on the whole URL, so the batch call is
   also what makes the preflight reusable.)

Not done on purpose:

- *No hot-linking of covers from the browser.* It would send the member's address to Apple/Open Library; the
  privacy text says the opposite.
- *No claims-only check for the cover GET* (the audit's option (b)). `screens` runs with `verify_jwt = false` (the
  monthly cron has no JWT), so a decoded-but-unverified token would be no check; and with the batch the check
  is once per list anyway.
- *No longer debounce.* 220 ms is Libellus' value; 17 % of calls are aborted keystrokes, but a slower field costs
  more than it saves. Revisit if the number stays above 15 % after this release.
- `push`, `send-auth-email`, `chat-media-sweep`: one call per real event, nothing to remove.

## 3. Estimate (per day, at the audit's traffic)

| | before | after | how |
|---|---|---|---|
| cover/poster GETs | 8,797 | ~2,300 batch POSTs | 3,154 searches; ≈ 70 % of them have an uncached preview, ≈ 1.3 batches each; minus repeats served from the phone |
| OPTIONS | 1,493 | ~400 | one per function URL per 10 min–2 h per phone instead of per 5 s |
| search / author / store POSTs | 3,154 | 3,154 | unchanged |
| push, auth mail, sweep, 404 | ~570 | ~550 | unchanged |
| **total** | **≈ 14,000** | **≈ 6,400** | −54 %: ≈ 190 k a month against 500 k |

`books_allowed` RPCs fall by the same ≈ 6.5 k (8.8 k per-cover checks become ≈ 2.3 k per-batch checks).
Only production can confirm it: compare `function_edge_logs` per function and method for a day after the release.
Old app versions keep calling the GETs until they update, so the first days sit between the two columns.

## 4. Deploy

`books` and `screens` must be deployed **before** (or with) the web release: a new app asks the batch call; an old
function answers it as a search (`{items: []}`), which the app reads as "no batch" and falls back to the GETs, so
nothing breaks, it just does not save anything until the functions are live.
`supabase functions deploy books` and `supabase functions deploy screens` (`screens` keeps `--no-verify-jwt`, see
`supabase/config.toml`). No migration, no secret, no change to `push`, `send-auth-email` or `chat-media-sweep`.

## 5. Tests

- `web/tests/preview-images.test.ts` (unit): the batch's pure parts, the loader (one call per moment, split at 8,
  session memory, failures not remembered, the on-device store with expiry and eviction, sign-out), the two
  searches with a fake client (one call, fallback to the GETs).
- `web/tests/books-batch-function.test.ts` and the new case in `screens-function.test.ts` (stack): the functions
  run for real as Deno processes against stubs: the order, hosts, the 8 limit, no member / banned → 403, the
  preflight header. No new e2e: the member-visible behaviour (covers appear in the palette) is the same, and the
  existing profile flow stubs the function in the browser.
