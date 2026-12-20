# Trappist

The repo's name. Members know the app as **Bookretreats** (the name, icon and wordmark: docs/DESIGN.md §6,
[docs/brand/](docs/brand/README.md)); "Trappist" never appears where a member sees it.

Mobile-first web app, installable from the home screen, on Supabase, for a small retreat community.
Native apps may follow after real use (SwiftUI scaffold parked in `ios/`). See [SPEC.md](SPEC.md).

## Running it locally

Needs Docker (for the local Supabase stack), Node 24 and pnpm.

```sh
supabase start                     # Postgres, Auth, Studio, Mailpit; applies migrations + seed
cd web
cp .env.example .env               # paste the anon key supabase start printed
pnpm install
pnpm dev                           # http://localhost:3000, best in a phone-sized viewport
```

Tests, from `web/` (with the stack running):

```sh
pnpm test                          # Vitest: data layer, stores and route guard against the local stack, no mocks
pnpm test:unit                     # only the files that need no stack (pure rules, stores with the Nuxt stand-in)
pnpm exec playwright install webkit # once
pnpm e2e                           # Playwright: the critical journeys on an iPhone viewport in WebKit (≈ 1 min)
pnpm guide                         # the install guide's screenshots (docs/guide/README.md), not a test
supabase test db                   # pgTAP, from the repo root
```

The Vitest suite reads the anon key from `supabase status` unless `SUPABASE_ANON_KEY` is set, and
reads the six-digit sign-in codes out of Mailpit.

`pnpm e2e` is one run at a time on the shared stack: it takes a Postgres advisory lock for the length
of the run and lets go at the end, so a second run (another checkout, another agent) prints
„Warte auf einen anderen e2e-Lauf auf dem geteilten Stack …" and starts when the first one is done —
after 15 minutes it gives up with an error. `E2E_NO_LOCK=1` skips the lock where the stack is nobody
else's (`pnpm guide` shares the setup and the lock). Each checkout's runs also write their fixtures
under a test domain of their own (`c-<hash>.test`, from the checkout's path) unless
`TEST_DOMAIN=mine.test` names another, so two checkouts on one stack never sweep each other's members.

`pnpm build` runs `nuxt generate` into `.output/public` locally; on Cloudflare Pages the build writes
`web/dist`, which is what Pages serves (see [Production](#production)).

### Push notifications locally

Web Push (#18) is sent by the Edge Function `supabase/functions/push`, which the database calls through pg_net
for every push event (`supabase/seed.sql` puts the local address `http://kong:8000/functions/v1/push` and the
local secret `local-push-webhook-secret` into Vault; on a stack set up before, the delivery test adds them).
The function needs a VAPID key pair and the secret, given to `functions serve` from a file outside the repo
(never a file called `.env`):

```sh
npx web-push generate-vapid-keys --json        # once; a pair for your machine only
cat > /tmp/trappist-push-local-secrets <<'SECRETS'
VAPID_PUBLIC_KEY=<publicKey from above>
VAPID_PRIVATE_KEY=<privateKey from above>
VAPID_SUBJECT=mailto:keepupwithnina@web.de
PUSH_WEBHOOK_SECRET=local-push-webhook-secret
PUSH_EXTRA_ENDPOINT_HOSTS=host.docker.internal
SECRETS
supabase functions serve --env-file /tmp/trappist-push-local-secrets   # repo root; Ctrl-C stops it
```

`PUSH_EXTRA_ENDPOINT_HOSTS` lets the function post to the delivery test's capture server on this machine;
otherwise it sends only to Apple's, Google's and Mozilla's push services. With the function served,
`pnpm test` also runs `tests/push-delivery.test.ts`: a message sent through the app's RPC arrives at a local
"device", is decrypted and checked (first name, no text), and a 410 deletes the subscription. Without it that
file is skipped and says so. For the app, put the public key in `web/.env` as `NUXT_PUBLIC_VAPID_PUBLIC_KEY`
(empty: no push UI). The Playwright flows use the development key
`BMNun7aR1NjIFUBW1DtHaW0M3jPuixLPUONC0-BpAke6gcRApY1sn6dlM8-oxjpcnRBVDneTf8U7I12nFh8LSF0` (public, local only;
its private half was never committed) and stand in for the browser's push side. A real phone needs HTTPS: see
„Testing on a phone before a release“ below (a tunnel to a throwaway local stack, never production).

### Testing on a phone before a release

`scripts/phone-round.sh` tests `main` on real iPhones over HTTPS against a **throwaway local** stack with test members, never
production (needs Docker, `supabase`, `cloudflared`, Node, pnpm; about a minute):

```sh
scripts/phone-round.sh            # start: prints the URLs and the logins
scripts/phone-round.sh code ida@trappist.local   # the sign-in code, if you would rather not open Mailpit
scripts/phone-round.sh stop       # tunnels, web server and stack gone, nothing left in the repo
```

- **Stack:** own project id `trappist-phone`, ports 598xx, from a copy of `supabase/` in `$TMPDIR/trappist-phone-round` with the
  tunnel URLs as auth site and redirect URLs; `supabase/config.toml` is only read. Seed: the dev seed plus `scripts/phone-round/seed.sql`:
  Ida, Berit, Clara, Mira, Lena (all complete and connected), Ida's Feed call „Wer liest mit?“ joined by Berit and Clara (the group
  is for Ida to make), Clara's group „Lesekreis Leipzig“ with history, `orga@trappist.local` (admin). The logins are printed;
  sign in with the e-mail and the code, which Mailpit shows (a third tunnel, so the phone can read it).
- **Tunnels:** three `cloudflared` quick tunnels (app, Supabase gateway with REST, Realtime, Storage and Functions, Mailpit).
  Why not a library: `untun` and Nuxt's `--tunnel` wrap the same cloudflared but tunnel only the dev server, one URL; the app needs
  a second for the API and a third for Mailpit. `localtunnel` is flaky with websockets and shows an interstitial page; ngrok's
  free plan allows one agent session with a browser warning page. cloudflared needs no account and handles websockets.
- **App:** `nuxt generate` (production build: the service worker and the manifest only exist there, and iOS push needs both) with
  `NUXT_PUBLIC_SUPABASE_URL` (the API tunnel), the anon key and the VAPID public key on the command line (no `web/.env`), served
  as static files on port 3102 (`PORT=…` changes it). A dev server's HMR socket would need a fourth tunnel.
- **Push:** a fresh VAPID pair per round (private half in the state directory only), `supabase functions serve` runs the `push`
  function with it, and the dev seed's Vault already points the database trigger at it. On iOS, push works only from the app on the
  Home Screen (iOS 16.4+): **install it from this round's URL every round** (the URLs change on each start: delete the old icon),
  then Profil → Einstellungen → Benachrichtigungen.
- **Caveats:** quick tunnels have no uptime promise (restart if one drops: `stop`, then start); the database is empty again after
  every start; Playwright's Chromium cannot subscribe to push (no FCM), so the automated proof posts to a capture server instead
  (`PHONE_ROUND_PUSH_EXTRA_HOSTS=host.docker.internal` lets the function do that; leave it unset for a real round).

### GIFs locally

The GIF picker (chat and feed comments) asks KLIPY through the authenticated Edge Function `klipy-gif`
(`supabase/functions/klipy-gif`, `[functions.klipy-gif] verify_jwt = false` in `supabase/config.toml`; the
function checks the caller itself and holds each member to 30 calls a minute). The key is the function secret
`KLIPY_API_KEY`, never in the app; without it the function answers `not_configured` and the picker shows an
error with Retry. Locally, put `KLIPY_API_KEY=<the Partner Panel test key>` in the `supabase functions serve`
secrets file (never committed) and serve the function:

```sh
supabase functions serve klipy-gif --no-verify-jwt --env-file /tmp/trappist-media-local-secrets
```

The Vitest suite never calls KLIPY (`tests/klipy.test.ts` reads recorded answers from `tests/fixtures/` and
drives the function call with a fake `invoke`), the Deno tests drive the handler with fakes
(`deno task test` in `supabase/functions/klipy-gif`), and the Playwright flow (`e2e/chat-media.spec.ts`)
stubs `functions/v1/klipy-gif` and `static.klipy.com` in the browser.

### Chat picture sweep locally

Pictures whose message is gone, and the photos of Feed posts that are gone (bucket `feed-media`, since the Feed's photo posts: the
same queue, the same function, one bucket after the other), are removed by the Edge Function `chat-media-sweep`, which the database
asks through pg_net (the seed puts the Vault values in; nothing is sent without them). Without the function
served the request fails quietly and the objects wait. To try it: add
`CHAT_MEDIA_SWEEP_SECRET=local-chat-media-sweep-secret` to the secrets file for `supabase functions serve`,
delete a conversation (or a member), and `select * from chat_media_trash` empties within seconds.
A development database collects old unsent uploads; the first run removes them all.

### Book search locally

The book lists' search is the Edge Function `books` (no key). Served as above, it asks the real Apple Books
and Open Library. For the tests, point it at the stub `tests/books.test.ts` starts on port 54397, and shorten
its memory so a second run asks the stub again (same file, same `functions serve`):

```sh
cat >> /tmp/trappist-media-local-secrets <<'SECRETS'
BOOKS_APPLE_BASE=http://host.docker.internal:54397/apple
BOOKS_OPENLIBRARY_BASE=http://host.docker.internal:54397/openlibrary
BOOKS_COVERS_BASE=http://host.docker.internal:54397/covers
SCREENS_WIKI_BASE=http://host.docker.internal:54397/wiki
BOOKS_ANSWER_MS=3000
BOOKS_APPLE_REST_MS=3000
SECRETS
supabase functions serve --env-file /tmp/trappist-media-local-secrets
```

To time the search against the real Apple and Open Library (`BOOKS_ANSWER_MS=0` in the secrets file, no stub bases),
`node web/scripts/book-search-bench.mjs upstream|function|legacy` times each source and the function (one answer
or the stream), and `pnpm exec playwright test -c playwright.guide.config.ts scripts/book-search-latency.spec.ts`
(with `BOOK_QUERIES=a,b,c`) keystroke → rows on the phone viewport. Both want queries nobody asked lately: the
sources answer a repeated one from their cache in a few ms. Apple allows about 20 calls a minute, so they pace themselves.

With that served, `pnpm test` runs the function part of `tests/books.test.ts` (query, ranking, a failing
source, covers, who may ask, keeping a cover and a poster, the backfill); without it that part is skipped and says so. The Playwright flow
(`e2e/edit-optimistic.spec.ts`) stubs the function in the browser. Without the function served at all the
fields work as before, just without suggestions.

The same function also has an author mode for the profile field "Auto-Buy-Autor:innen": `POST {author: "colleen hoo"}` →
`{items: [{key, name, top_work, works}]}` (at most 8, the most-read first; `{items: []}` when Open Library fails).
It uses `BOOKS_OPENLIBRARY_BASE` too. `tests/books-authors.test.ts` needs no `functions serve`: it starts the function with
Deno on a private port against its own Open Library stub (skipped without `deno`).

### Design tokens

`design/tokens.json` is the single source for colors, spacing, radii, type and motion. After editing
it: `cd design && pnpm install && pnpm tokens`, which rewrites `web/app/assets/css/tokens.generated.css`
(a Tailwind v4 `@theme`) and `ios/Trappist/UI/Theme/Tokens.generated.swift`. Never edit the generated
files; CI checks they match.

What CI runs and when (and how many Actions minutes that costs): [docs/CI.md](docs/CI.md).

### Sign-in mail

The six-digit code mail is generated like the tokens, from the same `design/tokens.json`:
`design/emails/magic_link.mjs` says what the mail says, `design/emails/shell.mjs` how it looks (tables,
inlined colours, system font fallbacks, no remote loads, a `prefers-color-scheme: dark` block). After
editing either: `cd design && pnpm emails`, which writes `supabase/templates/magic_link.html` and its copy
`deploy/supabase/templates/magic_link.html` (the CLI refuses a template outside its workdir). Never edit
the two HTML files; `pnpm emails:check` (CI, `tokens.yml`) fails when they differ from the generator.

The generator fails on text under 4.5:1 in either room, a mail over 20 KB, a missing `lang` or `<title>`,
anything the mail would fetch, and a missing `{{ .Token }}`. The light room is Blau, the app's default;
the dark room is Blau read the other way round (`design/emails/shell.mjs`), because the app has no dark
theme and a mail opened in a dark client must not show a white card.

To see the mail as a member gets it: `cd web && pnpm email:preview` screenshots phone and desktop, light and
dark, into `web/.email-preview/` (gitignored); `EMAIL_PREVIEW_OUT=<dir>` writes them somewhere else. The
mail as Supabase really sends it is in Mailpit (http://127.0.0.1:54324) after a sign-in.

Hosted: the hosted project reads its copy through `deploy/supabase/config.toml`, which goes out with
`supabase config push --workdir deploy`, by hand (see "Auth and database settings" above). The generator also
writes the same mail as a module, `supabase/functions/send-auth-email/magic_link.ts`, for the Send Email Hook
(below); the same `pnpm emails:check` guards it.

#### Sign-in mail through the hook, locally

The hook function (`supabase/functions/send-auth-email`, plan: `docs/plans/mail-fallback.md`) is never called by the
local stack, which sends to Mailpit. To see it work without a provider (needs Deno; the first run downloads
`standardwebhooks`):

```sh
node supabase/functions/send-auth-email/local.mjs --resend daily --brevo ok     # Resend's day is over → Brevo takes it
node supabase/functions/send-auth-email/local.mjs --resend daily --brevo down   # both refuse → 502 and its body
```

It starts stubs of Resend and Brevo, the function on port 3107 (`PORT=…`) with fake secrets, posts one correctly signed
event and prints the answer and what each stub received, including the call that tells the Orga
(`mail_trouble_report`; the stubs stand in for the project's API too). `--resend ok|paid|daily|down` (`paid`: a team with a
sending subscription and so no daily number), `--brevo ok|down`; the Resend stub answers with the quota headers Resend
really sends, so the function's own log line shows them. To use
`supabase functions serve --env-file <file>` instead, put `node …/local.mjs --print-env` (a made-up hook secret) and
`RESEND_API_KEY`/`BREVO_API_KEY` (any text) in the file, `RESEND_API_URL`/`BREVO_API_URL` pointing at stubs the
function's container can reach, and pass `--url` to the script. `pnpm test` runs `tests/send-auth-email.test.ts` (the
decisions) and, with Deno on the PATH, `tests/send-auth-email-function.test.ts` (the real function against the stubs).

### iOS (parked)

Needs Xcode 26+ and XcodeGen (`brew install xcodegen`). From `ios/`: copy
`Config/Secrets.example.xcconfig` to `Config/Secrets.xcconfig`, run `xcodegen`, open
`Trappist.xcodeproj`. The URL needs the `$()` trick in xcconfig (`http:/$()/127.0.0.1:54321`)
because `//` starts a comment there. Rules in `ios/AGENTS.md`.

### Local services

Studio runs at http://127.0.0.1:54323 and the local mailbox (sign-in codes, confirmations)
at http://127.0.0.1:54324.

### Invite codes

Signup is gated on a code, and **a code belongs to a weekend**: whoever signs up with a weekend's
code has that weekend from the start, and members never pick weekends themselves. A member who was
at another weekend enters its code under Profil bearbeiten → "Einladungscode einlösen" (one use of
the code, like a signup); the Orga adds and removes weekends on a member (Orga → Mitglied, logged in
the Protokoll). A code **without** a weekend is for the Orga's own purposes (onboarding another
admin): it admits, gives no weekend and cannot be redeemed; a profile completes without a weekend.
In Orga → Einladungen → Neuer Code the weekend is preselected (from a weekend's page: "Einladung für
dieses Wochenende"), "Ohne Wochenende (nur für die Orga)" is the explicit exception.

`supabase/seed.sql` creates these for local use:

| Code | Behaviour |
|---|---|
| `RETREAT26` | 100 uses, never expires, **no weekend** — the everyday one for walking the wizard |
| `WALD-LOKAL` | 1000 uses, never expires, weekend "Die Stille des Waldes" — signs up with a weekend, or redeem it |
| `MAI2026` | 10 uses, expires in 90 days, no weekend |
| `ONCE` | single use, for testing exhaustion |
| `ABGELAUFEN` | already expired, for testing the error |

The Orga's demo codes further down (`STILLE26`, `KUESTE26`, …) belong to their weekends too.

### Dev account

The seed also creates a confirmed member, **`dev@trappist.local`**, so you can sign in without
going through signup. Enter the address; the six-digit code arrives in Mailpit
(http://127.0.0.1:54324). Her profile is **complete** ("Dev Testerin", Leipzig), so she is on the
map and the map is open to her; to walk the wizard, sign up a new member with `RETREAT26` (no
weekend) or `WALD-LOKAL` (with one).

Fourteen more complete demo members live next to her, spread across Germany (`clara@`, `johanna@`,
`mira@`, … `@trappist.local`, all able to sign in the same way), with initials avatars (no photos). They
are made to look like the real group: women between 24 and 32, Romance first (Romantasy, New Adult,
Young Adult, now and then a Krimi or a Klassiker), with real, popular books. **Every profile field is
filled** (genres, Top 3, "Nicht meins", SuB-Leichen, Serien & Filme, Lesesprache, Drinks, Emojis, Hobbys,
bio, Instagram and Goodreads/READO; the handles are made up) and each has one to four weekends. Their
birthdays are spread around the day the seed runs (one today, others this week and month), so the
Orga's birthday views are never empty locally; only the year is fixed.

| Member | City | Reads | Good for demoing |
|---|---|---|---|
| Dev Testerin (`dev@`) | Leipzig | Romance, Young Adult, Klassiker | The account to click with; Volumne 16 and Die Stille des Waldes |
| Clara Weber | Hamburg | Literarische Fiktion, Romance | Austen and Rooney; the sheet tests read her (Middlemarch, Ulysses, "an der Elbe") |
| Johanna Krüger | Berlin | Romance, New Adult | Shares the most with Dev: *Stolz und Vorurteil*, Volumne 16 and Die Stille des Waldes; *Normale Menschen* with Clara and Greta; asked Dev (`incoming`) |
| Mira Hoffmann | Berlin | Krimi, Romance, Dark Romance | *Verity* with Marie, *Der Alchimist* "Nicht meins" with Johanna and Clara; connected to Dev |
| Lena Schmidt | München | Romantasy | The only member of Wintermärchen im Allgäu (map filter test); *Fourth Wing* with Paula, *Throne of Glass* with Sophie, *Fifty Shades* "Nicht meins" with Johanna and Greta |
| Sophie Wagner | Köln | Fantasy, Graphic Novels | *Throne of Glass* (Lena), *Das Lied der Krähen* and *Heartstopper* (Paula) |
| Anna Becker | Freiburg | Klassiker, Romance, Lyrik | Connected to Dev (chat, her number, her handles); *Stolz und Vorurteil* with Dev and Johanna, *Gilmore Girls* with Dev |
| Katharina Fischer | Dresden | Romance, Krimi | Dev asked her (`requested`); *Nur noch ein einziges Mal* with Marie, *Biss zum Morgengrauen* "Nicht meins" with Dev and Paula |
| Marie Schulz | Münster | Krimi, Romance | *Verity* with Mira, Hoover with Katharina, Meeresrauschen with Clara and Greta |
| Paula Neumann | Bremen | Young Adult, Romantasy | The youngest (24); *Fourth Wing* (Lena), *Faust* "Nicht meins" with Marie and Sophie |
| Helena Richter | Heidelberg | Klassiker, Historisch | Shares next to nothing with the rest, only two weekends |
| Greta Hansen | Kiel | Literarische Fiktion, Romance | Dev declined her (`none`; as Greta it reads `requested`); *Normale Menschen* with Clara and Johanna |
| Ida Lehmann | Nürnberg | Dark Academia, Krimi | Shares next to nothing, only Grünes Herz der Alpen with Lena and Paula |
| Nina Sommer (`nina@`) | Kassel | Romance, Literarische Fiktion | The host; *Daisy Jones & The Six* with Dev |
| Sandra Klein | Wiesbaden | Sachbuch, Business | Banned; nothing in common with anybody |

From the dev account's side the profile sheet shows every connect state: Johanna asked her
(`incoming`), she asked Katharina (`requested`), she and Anna and Mira are connected, and she declined
Greta. Instagram and Goodreads/READO are only shown to connected members, so on Dev's side they appear
on Anna's and Mira's sheets and on nobody else's. `supabase/seed.sql` lists them all.

To refresh the members on a running stack (after a change to the seed, with no `supabase db reset`),
run just that section; it is safe to run again and only touches the `@trappist.local` members:

```sh
sed -n '/^create temporary table seed_members/,/^drop table seed_members;/p' supabase/seed.sql \
  | docker exec -i supabase_db_trappist psql -U postgres -v ON_ERROR_STOP=1
```

For the Orga tab (M5) the seed adds **`nina@trappist.local`** (Nina Sommer, Kassel), admin **and the
host** (Gastgeberin), who has written to the dev account as host; **`orga@trappist.local`**, an admin
who never completes a profile (like the owner's own account: invisible to members, the Orga tab works
all the same); and Sandra Klein (`sandra@`), banned by Nina, whose sign-in is refused. Invite codes
with usage (`STILLE26` active and used by three, `KUESTE26` new, `VOLUMNE16` used up and expired,
`AUSTEN25` revoked), four reports (one from a chat, one resolved) and a few Protokoll lines come
with them. `dev@trappist.local` stays a normal member.

### Production

Live at **https://app.bookretreats-with-nina.com** since 2026-10-03 (#29), set up like Libellus
(fabkho/libellus#18). Nothing here needs a secret in the repo. What is live is the latest **release**
(below, "Releases"), not `main`: a release brings the migrations, the edge functions and the web app out
together. The steps in this section that are not a migration or a function deploy (secrets, Vault values, a
backfill, the auth settings) stay by hand: the release pull request says to check here before merging it.

| Piece | Where | Notes |
|---|---|---|
| App | Cloudflare Pages project `trappist` | GitHub integration: the branch `production` (moved by a release) → production; every other branch, `main` included (`main.trappist.pages.dev`), and every PR → a preview (`<hash>.trappist.pages.dev`, with a comment on the PR) |
| Database, auth, photos | Supabase project `trappist` (`mtgmjgogkmjhsdzsuegl`), org "bookretreats", `eu-central-1` | Pro plan: never paused, daily backups. The quotas that matter: 250 GB egress, 100 GB file storage, 500 concurrent Realtime connections, 5 M Realtime messages and 2 M Edge Function invocations a month |
| Sign-in mail | Resend, domain `bookretreats-with-nina.com` (region Ireland) | Sender `Bookretreats <login@bookretreats-with-nina.com>`, custom SMTP in Supabase. Free plan: 100 mails a day. **Fallback, built and switched off:** Brevo (300 a day, branded footer) through the Send Email Hook, see "Production: the sign-in mail through our own hook" |
| Domain | Cloudflare zone `bookretreats-with-nina.com` | `app` CNAME → `trappist.pages.dev` (proxied) |
| City search | Geoapify, project "trappist" | Key restricted by Allowed HTTP Origins |

**Pages build settings:** root `web`, command `pnpm build`, output `dist` (Nitro's Cloudflare Pages
preset writes there on Pages, not to `.output/public`), no Wrangler config. Environment variables,
the same for Production and Preview: `NODE_VERSION=24`, `NUXT_PUBLIC_SUPABASE_URL`,
`NUXT_PUBLIC_SUPABASE_ANON_KEY`, `NUXT_PUBLIC_GEOAPIFY_KEY`, and once push is enabled (below)
`NUXT_PUBLIC_VAPID_PUBLIC_KEY`. (The GIF picker needs no public key: it calls the `klipy-gif` Edge Function.) All of them are public by design (they ship
in the bundle): the database is protected by RLS and the RPCs' own checks, the Geoapify key by its
allowed origins (`https://app.bookretreats-with-nina.com`, `^https://([a-z0-9-]+\.)?trappist\.pages\.dev$`,
`http://localhost:3002`). **Previews talk to the production database**, as Libellus's do: sign in
there with your own account only.

**Production: enabling push** (#18). Until these are done the app shows no push UI and the database posts
nothing; they can be done in any order, push works once all are in:

1. Generate the VAPID pair yourself, on your machine: `npx web-push generate-vapid-keys`. The private key
   goes nowhere but the next step (not into the repo, not into a chat, not to an agent).
2. Function secrets (you type the private key):
   `supabase secrets set --project-ref mtgmjgogkmjhsdzsuegl VAPID_PRIVATE_KEY=… VAPID_PUBLIC_KEY=… VAPID_SUBJECT=mailto:keepupwithnina@web.de PUSH_WEBHOOK_SECRET=…`
   where `PUSH_WEBHOOK_SECRET` is a fresh random value (`openssl rand -hex 32`).
3. `supabase db push` (the migration `20261220120000_web_push.sql`: tables, triggers, pg_net, the daily sweep).
4. `supabase functions deploy push --project-ref mtgmjgogkmjhsdzsuegl` (`verify_jwt = false` comes from
   `supabase/config.toml`; the function checks the secret instead).
5. The two Vault values, in the SQL editor (the same secret as in step 2):
   ```sql
   select vault.create_secret('https://mtgmjgogkmjhsdzsuegl.supabase.co/functions/v1/push', 'push_function_url');
   select vault.create_secret('<the PUSH_WEBHOOK_SECRET>', 'push_webhook_secret');
   ```
6. Cloudflare Pages, Production and Preview: `NUXT_PUBLIC_VAPID_PUBLIC_KEY=<the public key>`, then redeploy.
7. Test on a real iPhone (the app installed from the home screen, iOS 16.4+) and an Android phone: Einstellungen →
   "Benachrichtigungen aktivieren", then have a second account write, ask and accept. `select kind, sent_at, error
   from push_events order by created_at desc limit 10` shows what was sent.

**Production: enabling GIFs.** The chat's and feed's GIF picker is KLIPY's (https://klipy.com/api-overview;
free, no production fee), searched through our Edge Function `klipy-gif` (`supabase/functions/klipy-gif`;
secret `KLIPY_API_KEY`): the browser never talks to KLIPY's search and carries no key. A GIF message holds
KLIPY's address (`messages.media_url`); nothing is copied into our storage. Previews and sent GIFs are loaded
from `static*.klipy.com` as KLIPY returns them.

1. In the KLIPY Partner Panel (https://partner.klipy.com) create the platform and its key (API Keys). A new key
   is in Testing mode (100 calls an hour); content filter: the strictest rating; ads: off. The function also asks
   for `content_filter=high` and `format_filter=webp` on every call. Once the picker runs, request Production
   access in the panel (a screen recording of the working integration is what KLIPY asks for).
2. Function secret, once (takes effect on the next request):
   `supabase secrets set --project-ref mtgmjgogkmjhsdzsuegl KLIPY_API_KEY=<the app key>`.
   The release workflow deploys every directory under `supabase/functions/` (`_shared` and dot directories
   skipped), so `klipy-gif` goes out with the release (`verify_jwt = false` comes from
   `supabase/config.toml` and the function checks the caller itself); or deploy it by hand:
   `supabase functions deploy klipy-gif --project-ref mtgmjgogkmjhsdzsuegl`.
3. `supabase db push` (the release applies it): the migration `20270521120000_edge_rate_hit.sql` creates the
   service-role-only `edge_rate_limits` table and `edge_rate_hit()` used by the function's per-member minute
   (additive; changes no existing row). The earlier `20270305120000_klipy_gifs.sql` (`messages.media_url`,
   `send_gif`, dropping `gifs_allowed()` and `chat_media_post_allowed()`) is already applied.
4. Clean up the abandoned browser-key design: remove `NUXT_PUBLIC_KLIPY_KEY` from Cloudflare Pages (Production
   and Preview) and redeploy; unset `GIPHY_API_KEY` and, if it was ever set, any old `KLIPY_API_KEY` value and
   then set the new one as in step 2. Remove what GIPHY left:
   `supabase functions delete gifs --project-ref mtgmjgogkmjhsdzsuegl` (the release workflow deploys what is in
   the repo and never deletes) and `supabase secrets unset --project-ref mtgmjgogkmjhsdzsuegl GIPHY_API_KEY`.
   GIFs sent before stay as they are: they are copies in `chat-media`.
5. On a phone: open a chat or a Feed post → "GIF", search or pick a topic, send; the other side sees it,
   Friends says "GIF"; without `KLIPY_API_KEY` the palette says GIFs are unavailable and offers Retry.

**Production: sweeping chat pictures.** A chat picture must not outlive its message. The database queues the
objects of deleted messages and asks the Edge Function `chat-media-sweep` to remove them through the Storage
API; an hourly pg_cron job (`sweep-chat-media`, created by the migration; `pg_cron` and `pg_net` are already
on, as for push) asks too and removes uploads older than 24 h that no message points at. The Feed's photos (`feed-media`) use the
same queue and function (`chat_media_trash.bucket`): the function now takes both buckets, so it must be deployed with the release that
ships the Feed's photo posts. Until steps 1-4 are done the objects stay (nothing breaks).

1. `supabase db push` (the migration `20270303120000_chat_media_sweep.sql`: the queue, the triggers, the
   service-role functions, the cron job).
2. `supabase secrets set --project-ref mtgmjgogkmjhsdzsuegl CHAT_MEDIA_SWEEP_SECRET=…` with a fresh random value
   (`openssl rand -hex 32`; not the push secret).
3. `supabase functions deploy chat-media-sweep --project-ref mtgmjgogkmjhsdzsuegl` (`verify_jwt = false` from
   `supabase/config.toml`; the function checks the secret instead).
4. The two Vault values, in the SQL editor (the same secret as in step 2):
   ```sql
   select vault.create_secret('https://mtgmjgogkmjhsdzsuegl.supabase.co/functions/v1/chat-media-sweep', 'chat_media_sweep_url');
   select vault.create_secret('<the CHAT_MEDIA_SWEEP_SECRET>', 'chat_media_sweep_secret');
   ```
5. Check: `select public.chat_media_sweep_kick();`, then `select * from net._http_response order by created
   desc limit 1;` should say 200 with `{"status":"ok",…}`; `select count(*) from storage.objects where
   bucket_id = 'chat-media' and not exists (select 1 from public.messages m where m.media_path = name)` falls to
   the objects younger than a day. `select jobname, schedule from cron.job` lists `sweep-chat-media`.

**Production: enabling the book search.** The book lists ask our Edge Function `books`, never Apple or Open
Library directly. No key, no secret. Until it is deployed the fields work without suggestions.

1. `supabase db push` (the migration `20270119120000_book_search.sql`: `books_allowed()`).
2. `supabase functions deploy books --project-ref mtgmjgogkmjhsdzsuegl` (`verify_jwt = true` from
   `supabase/config.toml`; the function also checks that she has a profile and is not banned).
3. On a phone: Profil bearbeiten → Top 3, type "I am Leg"; "I Am Legend, Richard Matheson · 1954" comes up
   with its cover; a tap fills both fields. Apple allows about 20 searches a minute from our server; the
   function remembers answers for ten minutes and leaves Apple alone for a minute after a refusal (Open
   Library answers alone then).

**Production: covers kept with the book.** A picked book's cover and a series' or film's poster are copied by the
same Edge Function `books` into our own public Storage bucket `covers` (no key, no secret; Privacy: what it asks and
what reaches whom is in the legal README). Until step 3 has run, books and titles saved earlier show the
generated cloth instead of a cover.

1. `supabase db push` (the migration `20270126120000_book_covers.sql`: the bucket `covers`, `books.cover`,
   `screen_posters`, `screen_covers()`, the service-only functions, `set_books`, `member_profile`,
   `export_my_data`). Read `supabase db push --dry-run` first.
2. `supabase functions deploy books --project-ref mtgmjgogkmjhsdzsuegl` (the same function as the book search; it
   gains `store`, `screens` and `backfill`). Nothing to configure: it uses `SUPABASE_SERVICE_ROLE_KEY`, which the
   runtime provides.
3. **Covers: backfill**, once, for the rows that exist already (the project's service role key is the Dashboard's
   Project Settings → API Keys → *Legacy* `service_role`; the function gateway wants the JWT form):

   ```sh
   SUPABASE_URL=https://mtgmjgogkmjhsdzsuegl.supabase.co SUPABASE_SERVICE_ROLE_KEY=… \
     supabase/scripts/backfill-covers.sh
   ```

   It asks `POST /functions/v1/books {"backfill": {"limit": 30, "offset": n, "only": "books"|"screens"}}` round
   after round: each book without a cover is searched like a member's typing ("title author", Apple Books, then
   Open Library; the best hit whose title is the same is kept), each series or film title without a poster is
   looked up (Apple TV, Wikipedia), and the rows are filled. Safe to repeat; Apple's 20 calls a minute apply, so a
   production-sized run takes minutes, not seconds (Open Library answers alone while Apple rests). It prints a line
   per round and ends with the counts (and says so if some titles could not be looked up because Apple was resting:
   wait a minute and run it again, it only does what is left). Books the catalogues do not know stay without a cover (the cloth) and are
   skipped by `next_offset`; a series with no poster is remembered for a week.
4. Check: `select count(*) filter (where cover is null), count(*) from public.books;` and
   `select count(*) filter (where cover is null), count(*) from public.screen_posters;` in the SQL editor.
5. On a phone: pick a book suggestion in Top 3, save; the book has its cover in "Mein Profil" (once the screens
   draw them).

Locally, the tests point the function at the same stub as the book search; the Wikipedia part needs one more line in
the secrets file (`SCREENS_WIKI_BASE=http://host.docker.internal:54397/wiki`, see "Book search locally"). To fill the
seeded members' covers from the real Apple, Open Library and Wikipedia, serve the function with a secrets file
**without** the `BOOKS_*` / `SCREENS_*` lines and run the script against `http://127.0.0.1:54321` with the local
service role key (`supabase status -o env | grep SERVICE_ROLE_KEY`).

### Sentry (errors and performance, issue #278)

`@sentry/nuxt` in `web/`, **off until a DSN is set**: `NUXT_PUBLIC_SENTRY_DSN` empty means no Sentry code is
downloaded and no request goes out (the SDK sits in its own lazy chunk, `sentry-<hash>.js`, which the service
worker does not precache and the page does not prefetch). Only an **EU DSN** (`*.ingest.de.sentry.io`) is accepted; a US
one is ignored. Edge Functions are **not** covered (the Deno SDK is a separate decision).

What it does: unhandled errors, unhandled promise rejections and Vue errors; traces for about 10 % of sessions
(route changes and the requests to Supabase with status and duration, no headers); crash-free sessions per release
(release = `version.txt`); environment `production` (the live address), `preview` (`*.pages.dev`) or `dev`.
No session replay, no feedback widget, no user, no IP. `app/utils/sentryScrub.ts` strips e-mail addresses, member ids, query
strings, headers, cookies, bodies, console output and Sentry's click selectors from every event and transaction before it
leaves the phone (`tests/sentry.test.ts`). What it adds back for finding a fault: the browser (name, major version), the
system (name, version) and the device family (iPhone, iPad, Android, Mac, …; never a model), read from the User-Agent,
which itself never goes out; and where a tap landed, as tag names and the app's test ids
(`div[data-testid="member.sheet"] > button[data-testid="profile.photoButton"]`; no id, class, label or text).

**„UI frozen“:** a timer (`app/utils/uiFrozen.ts`) asks for a tick every second; when the main thread was
blocked for 5 s or more, the next tick reports one warning „UI frozen for N s“ with the duration and the route pattern
(`/members/:id`), at most 3 a page load, never while the app was in the background. Sleep is not a freeze: a sleep signal (`freeze`/`resume`, `pagehide`/`pageshow`,
`blur`/`focus`, visibility) resets the clock, and where the browser has long tasks / long animation frames (Chrome, Android)
a gap counts only when they cover at least half of it. iOS Safari has neither, so there a gap over 60 s is taken for sleep and
anything from 5 to 60 s is reported. It is an exception `UIFrozen` (no stack, fingerprint `ui-frozen`), not a message.
`scrubEvent` never drops an event: if it throws, a minimal event (type, scrubbed message, release, route, tag `scrub.failed`)
goes out. Sentry's own long-task / INP
spans come with the traces as well.

**What the owner does once**
1. sentry.io → create an account, organisation with **data region EU (Frankfurt)**, a project of platform *Vue*
   (name e.g. `trappist-web`). Settings → Security & Privacy of the organisation and the project: **Prevent storing of IP
   addresses** on, **Data scrubbing** and **Use default scrubbers** on. Check what retention the plan really keeps (Free: 30 days; the Datenschutz text says 90 days, "possibly 30"; adjust it to the plan).
2. Cloudflare Pages → project `trappist` → Settings → Variables: `NUXT_PUBLIC_SENTRY_DSN=<the project's DSN,
   Settings → Client Keys>` for **Production and Preview** (it is public by nature, like the other `NUXT_PUBLIC_*`),
   then redeploy. Remove it again and redeploy: Sentry is off.
3. Source maps (optional): create an organisation auth token (Settings → Auth Tokens, scopes `project:releases` +
   `org:read`). GitHub → Settings → Environments → `production` → **secret `SENTRY_AUTH_TOKEN`**, and repository
   **variables** `SENTRY_ORG` and `SENTRY_PROJECT` (the slugs). The release workflow's job „source maps to Sentry“
   then builds the released commit once more with maps (`SENTRY_SOURCEMAPS=1`) and uploads them for the release;
   without the secret the job does nothing and stays green. The maps are never deployed.
4. Alerts (Sentry → Alerts): new issue, error spike, and a failed-request rate for requests to `/rest/v1/rpc/*`
   (transactions with `http.response.status_code` ≥ 500) to the owner's mail.
5. Datenschutz: the owner approves the new paragraph in `web/app/content/legal/datenschutz.md` (processor
   Sentry; the DPA is accepted in Sentry → Settings → Legal & Compliance) before the DSN is set in Production.

Local: leave `NUXT_PUBLIC_SENTRY_DSN` empty. To try it, put an EU DSN into `web/.env` and open the app on `localhost`
(environment `dev`).

### Serien & Filme (TMDB)

„Lieblings-Serien & Filme“ (none, or three to ten) are searched in **TMDB** (themoviedb.org) through the Edge Function `screens`
(`supabase/functions/screens`; what it answers: docs/parity.md, "Serien & Filme (TMDB)"). It needs one secret, `TMDB_TOKEN`, TMDB's v4
„API Read Access Token“ (Settings → API at themoviedb.org; the long one that starts with `eyJ`).

**Production**, once: `supabase secrets set TMDB_TOKEN=… --project-ref mtgmjgogkmjhsdzsuegl` (done by the owner; the release's deploy step
publishes the function with the others, and keeps the secrets). Then, the backfill for the titles members typed before the search (the
migration made them rows without a TMDB entry); `supabase/scripts/backfill-screens.sh` asks the function, as the operator, for the TMDB
entry of each (same keys as "Covers: backfill"):

```sh
SUPABASE_URL=https://mtgmjgogkmjhsdzsuegl.supabase.co SUPABASE_SERVICE_ROLE_KEY=… supabase/scripts/backfill-screens.sh
```

Check: `select count(*) filter (where tmdb_id is null), count(*) from public.screens;` (the rest are titles TMDB did not know under that
title: they stay as typed). **TMDB allows no cached data older than six months**, so
`supabase/scripts/backfill-screens.sh refresh` has to run at least every five months (it asks TMDB again for the entries that are 150 days old
and updates title, year and poster; an entry TMDB no longer has becomes a typed title). A monthly job does it by itself (below); the
script stays for a run by hand.

**Production: refreshing TMDB data monthly.** The migration `20270313120000_screens_refresh_cron.sql` schedules `refresh-screens-tmdb`
(pg_cron, `17 4 3 * *`: the 3rd of every month, 04:17 UTC). `screens_refresh_kick()` asks the function `screens` with `{refresh: {limit: 100}}`
and the shared secret in `x-refresh-secret`; the function refreshes the entries last looked at 150 days ago. An entry is then at most 150 + 31
days old at its next look, inside TMDB's six months. One call covers the month for about 50 members: a call that could not cover all the due
entries (`remaining` in the answer, see `net._http_response`) is finished by `supabase/scripts/backfill-screens.sh refresh`, by hand. The job
sends nothing while Vault lacks its two values, locally for instance. The function is called without a JWT (`verify_jwt = false` for
`screens` in `supabase/config.toml`); the secret is its check, and the members' and the operator's checks stay as they were.

One-time setup on production, after the release that ships the migration and the function (before that the job's call is refused, and nothing
else changes):

1. `supabase secrets set --project-ref mtgmjgogkmjhsdzsuegl SCREENS_REFRESH_SECRET=…` with a fresh random value (`openssl rand -hex 32`; not
   the chat sweep's nor push's secret). The function reads it as `SCREENS_REFRESH_SECRET`.
2. The release's deploy publishes `screens` with `verify_jwt = false` from `supabase/config.toml` (the function checks the member's token
   itself); no step by hand. Until it is live, the gateway still wants a JWT and the job's call fails with 401.
3. The two Vault values, in the SQL editor (the same secret as in step 1):
   ```sql
   select vault.create_secret('https://mtgmjgogkmjhsdzsuegl.supabase.co/functions/v1/screens', 'screens_refresh_url');
   select vault.create_secret('<the SCREENS_REFRESH_SECRET>', 'screens_refresh_secret');
   ```
4. Check: `select public.screens_refresh_kick();`, then `select status_code, content from net._http_response order by created desc limit 1;`
   should say 200 with `{"entries":{…}}`. `select jobname, schedule from cron.job` lists `refresh-screens-tmdb`.

**Locally**, the functions' secrets file takes the token (the file is outside the repo and never called `.env`):
`TMDB_TOKEN=…` on a line of `/tmp/trappist-media-local-secrets` (the owner's is in `~/orca/specs/trappist/tmdb-local.env`), then
`supabase functions serve --env-file /tmp/trappist-media-local-secrets` as for the book search. The tests do not need it:
`web/tests/screens-function.test.ts` starts the function as a Deno process of its own (port 3121, `deno` installed) against a TMDB stub
(`TMDB_BASE` and `TMDB_IMAGE_BASE` point at it), and `e2e/support/screens.ts` answers the function in the browser, like the book search.
Attribution (logo and notice, as TMDB's terms ask) is in Einstellungen → Über die App and the Impressum; the Datenschutz names TMDB.

**Migrations and edge functions** go out with a release (below): `db push --include-all` (never the
seed) and `functions deploy --use-api` for every function. The enabling steps above that say
`supabase db push` or `supabase functions deploy` are what a release does now; their other steps
(secrets, Vault, the backfill, a test on a phone) are still by hand. By hand, if ever needed (a release is
the normal way):

```sh
supabase login
supabase link --project-ref mtgmjgogkmjhsdzsuegl
supabase db push --dry-run   # read the list first
supabase db push
```

A migration that changes the ban guard (`pgrst.db_pre_request`) carries its own
`notify pgrst, 'reload config';` at the end (delivered when the migration commits), so the release needs
no SQL editor step afterwards.

A migration that touches a hot table (`profiles`, `feed_posts`, `messages`, …) opens with
`set lock_timeout = '3s';` — and `set statement_timeout = '60s';` when it builds an index or backfills — so a
DDL that cannot get its lock fails in seconds instead of queueing members behind it (audit 2026-10-14, row 7).
Each file is applied in its own transaction, so the one that gave up rolled back and the release can be re-run
(the Migrations step waits 30 s and retries itself once on a lock timeout).

**Auth and database settings** live in `deploy/supabase/config.toml`, the hosted project's own small
config (site URL, redirect URLs, confirmations on, six-digit codes valid an hour, the two German
templates from `supabase/templates/magic_link.html`, copied to `deploy/supabase/templates/` because the CLI
refuses paths outside its workdir (CI checks the copy is identical), SMTP, 100 mails an hour, SSL enforced, and the Send Email Hook
block, `enabled = false`). It
declares only what it means to manage; `config push` leaves everything else alone:

```sh
supabase config diff --workdir deploy --project-ref mtgmjgogkmjhsdzsuegl
supabase config push --workdir deploy --project-ref mtgmjgogkmjhsdzsuegl
```

Every release runs the `diff` and shows it in its summary ("Auth settings"); it never runs `push`, which
stays by hand.

The SMTP password (the Resend key) is not in the file: with `RESEND_SMTP_KEY` unset, `push` reports
it "not set" and keeps the hosted one. It was put there by Resend's Supabase integration. Turning on
SSL enforcement restarts the database (about two minutes).

**Production: the sign-in mail through our own hook** (manual, owner-run; built and **switched off**, plan
`docs/plans/mail-fallback.md`). Resend's free plan allows 100 mails a day, the members are about 95: on a busy day
`signInWithOtp` would fail until 00:00 UTC. Supabase allows one SMTP host, so the fallback runs through the
**Send Email Hook**: Auth posts every mail to the Edge Function `send-auth-email`, which sends the same sign-in mail
through Resend and, when Resend refuses (its `429 daily_quota_exceeded`, or anything else), through Brevo (free: 300 a day,
a Brevo footer in the mail). Both refusing answers `502`, so the app shows its „etwas schiefgegangen“ sentence instead of
leaving a member waiting. Nothing changes for a member (`docs/parity.md`). In this order:

1. Brevo: account, authenticate the domain (its DKIM/verification records in Cloudflare; leave the apex SPF and `_dmarc` as
   they are, see Mail DNS below), add the sender `login@bookretreats-with-nina.com`, create an **API v3** key. The privacy
   policy (`web/app/content/legal/datenschutz.md`) already names Brevo as the fallback sender of the codes.
2. Secrets on the function: `supabase secrets set RESEND_API_KEY=… BREVO_API_KEY=… SEND_EMAIL_HOOK_SECRET='v1,whsec_…' --project-ref mtgmjgogkmjhsdzsuegl`
   (`SEND_EMAIL_HOOK_SECRET`: `openssl rand -base64 32`, prefixed `v1,whsec_`, or the one the dashboard generates; before step 4).
3. The function goes out with the release like every function (`verify_jwt = false`, `supabase/config.toml`); by hand
   `supabase functions deploy send-auth-email --use-api`. With the hook off nobody calls it.
4. Enable: Dashboard → Authentication → Hooks → Send Email → HTTPS, URL
   `https://mtgmjgogkmjhsdzsuegl.supabase.co/functions/v1/send-auth-email`, the same secret. Or `enabled = true` in
   `deploy/supabase/config.toml` (`[auth.hook.send_email]`, off in the file) and
   `SEND_EMAIL_HOOK_SECRET=… supabase config push --workdir deploy --project-ref mtgmjgogkmjhsdzsuegl`.
5. Sign in once with a real address; Dashboard → Edge Functions → `send-auth-email` → Logs says `sent via resend
   [resend=sent daily=37 monthly=412]` — the mail went out, and the line carries Resend's own count for the day and the
   month (`daily=none` when its answer has no daily number: a team with a sending subscription has no daily cap). A day
   Resend refuses reads `sent via brevo [resend=daily_quota_exceeded daily=100 monthly=412 brevo=sent]`; both shapes are
   in `docs/plans/mail-fallback.md` §3, and both appear only once the function is deployed (step 3).

**The Orga is told when mail has trouble** (plan §9; nothing happens while the hook is off). Whenever Resend did not send
alone, the function tells the database afterwards (`mail_trouble_report`, service role, through the `SUPABASE_URL` and
`SUPABASE_SERVICE_ROLE_KEY` the runtime provides: no new secret): a Protokoll line `mail_fallback` / `mail_failed`
(no actor, the recipient's account id, each provider's name, status and word, never the code or the address), and a
Web Push to the admins („Anmelde-Mail: Resend-Limit erreicht, Brevo hat übernommen“ / „Anmelde-Mail konnte nicht gesendet
werden“), at most one per kind and hour, on by default, a switch under Einstellungen → Orga. The Orga's home shows
„Mail: Fallback heute 3×“ on a day with trouble. It needs the push setup of "Production: enabling push".

**Rollback, one step, no deploy:** switch the hook **off** (Dashboard → Authentication → Hooks → Send Email). Supabase's own
SMTP path through Resend (still in `deploy/supabase/config.toml`) is back at once. Only the sign-in mail is handled: with
the hook on, an invite from the dashboard or a password reset would be refused (the app has neither).

**Mail DNS** (zone `bookretreats-with-nina.com`): **sending** is unchanged, as in the sign-in mail row
above — DKIM at `resend._domainkey`, SPF and the bounce MX on `send.`/`rsend.` (Resend's envelope
domains). **Inbound** is Cloudflare Email Routing, added 2026-10-14: the zone held no MX records at
all, so mail to `login@bookretreats-with-nina.com` was refused, and since `login@` is the sender of
the sign-in mail, a reply to it bounced. Email Routing adds its own three MX
(`route1.mx.cloudflare.net` 10, `route2.mx.cloudflare.net` 81, `route3.mx.cloudflare.net` 10) and a
`cf2024-1._domainkey` TXT record, and it refuses to finish configuring while a foreign SPF record
sits on the apex, so the apex is no longer bare: it reads
`v=spf1 include:_spf.mx.cloudflare.net -all`. Forwarding runs through that include and the `-all`
stays hard deliberately, so only Cloudflare's forwarder may put the domain on an envelope — do not
"restore" the bare `-all`, that is what blocked the setup. Two rules forward `login@` and `dmarc@`
at `bookretreats-with-nina.com` to the owner's mailbox (`fab.kirchhoff98@gmail.com`, a destination
already verified in the account, so no confirmation mail was needed); a disabled catch-all drop rule
means nothing sent to any other address at the domain is delivered. `_dmarc` itself is unchanged —
`v=DMARC1; p=none; rua=mailto:dmarc@bookretreats-with-nina.com; adkim=r; aspf=r; pct=100` — but the
reports it asks for can only arrive now that `dmarc@` has somewhere to go; raising `p=none` stays a
separate, deliberate step after a few clean weeks. The website's "Coming Soon Gate" redirect rule in
that zone matches only the apex and `www`, so `app.` is not caught by it.

Email confirmations are on locally (`supabase/config.toml`), as they are in the hosted project:
signing in means reading a six-digit code out of the mailbox anyway, and the confirmation is what
finishes a signup — the invite is consumed and the account created then, not when the code is
requested, so an address that is never proved costs nothing. Unfinished signups older than a day are
swept up hourly by `public.purge_abandoned_signups()` (pg_cron).

**First accounts:** the owner (`fabian@fabkho.dev`) signed up with the one-off code `START26` and
was made admin from the SQL editor (below); Nina gets admin and host the same way. Weekends are
entered by Nina in Orga → Wochenenden (past ones too), each with its invite code ("Einladung für
dieses Wochenende"); whoever signs up with it has that weekend. A code without a weekend
is the Orga's: it gives none, and a profile completes without one.

### Releases

Merging a pull request into `main` changes nothing members see. Production moves only with a
**release**: a version (`vX.Y.Z`, semantic), its notes in `CHANGELOG.md`, and one workflow run that
brings the database, the edge functions and the web app to it, in that order.
`.github/workflows/release.yml` does it, as in Libellus; [release-please](https://github.com/googleapis/release-please)
writes the version and the notes from the conventional commits. `CHANGELOG.md` is for the owner and the
agents (commit subjects are English, members read German), so members get **their own notes**: one German
file per release with member-facing changes, `web/app/content/whats-new/<version>.md` (README there): "du",
short, friendly, five to seven bullets, no technical words. The build embeds the note of `version.txt`'s
version; Einstellungen shows „Version x.y.z · Was ist neu“ (it opens the newest note there is), and after
an update the signed-in app opens the note once on each device (local storage `bookretreats.whatsNew`).
A release without a note for its version (only fixes) shows the version line but opens nothing by itself.

**How to release**

1. Merge pull requests into `main` as before. On every code merge release-please updates one open pull
   request, **"chore(main): release x.y.z"**: `CHANGELOG.md` with a section for the next version,
   `version.txt` and `.release-please-manifest.json`. A `fix:` or `perf:` makes a patch, a `feat:` a
   minor, a `!` or a `BREAKING CHANGE:` footer a major. The notes list *Features*, *Fixes*, *Performance*
   and *Reverts*; `docs`, `test`, `ci`, `build`, `refactor`, `style` and `chore` are left out
   (`release-please-config.json`). A merge that changes only docs, Markdown or `deploy/` starts no run;
   its commits join the release pull request with the next code merge. A commit with a
   `Release-As: 2.0.0` footer forces a version.
2. **Every release with changes members will notice gets its German note** (`web/app/content/whats-new/x.y.z.md`,
   x.y.z = the version the release pull request names). Write it from the release pull request's
   `CHANGELOG.md` section, in an ordinary pull request merged into `main` **before** the release pull
   request: the note is built into that release's web app. (The release pull request's own branch is
   rewritten on every merge, so a note added there is lost.) A note for a version not released yet is ignored.
3. When `main` is ready to ship, read the release pull request and **check this README's "Production"
   for one-off steps** the merged work needs (a function secret, a Vault value, a backfill, an auth
   setting in `deploy/supabase/config.toml`); do the ones that must come first. Then **merge it**.
   Release-please rewrites it on every merge, so a hand edit to its branch lasts only until the next one.
4. The push of that merge runs the workflow again. Its first job tags `vX.Y.Z` and creates the GitHub
   release. Then, in the same run, **`flows`** runs the 18 Playwright flows against a local Supabase
   stack (the 47 flows of before the e2e diet took about 9 billed minutes; to be measured again): red, and the release stops there, with nothing deployed. Then **`deploy`**, in
   the GitHub environment `production`:
   1. checks that the tag is on `main` and that `production` only moves forward;
   2. links the hosted project (`SUPABASE_PROJECT_REF`), prints `supabase db push --linked --include-all
      --dry-run`, then applies it (never the seed). A failure stops here: nothing else changes;
   3. deploys every function under `supabase/functions/` (`books`, `chat-media-sweep`, `push`, `screens`) with
      `supabase functions deploy <name> --use-api`; `verify_jwt` comes from `supabase/config.toml`
      (`push`, `chat-media-sweep` and `screens` false, `books` true). Their secrets are not touched;
   4. moves the branch **`production`** to the tag with the environment's deploy key. Cloudflare Pages
      builds `production` as the live site; the build shows as the Pages check on the tagged commit;
   5. compares the hosted auth settings with `deploy/supabase/config.toml` (read-only);
   6. writes a summary on the run: the migrations applied, the functions deployed, where `production`
      points, where to watch the Pages build, and the auth settings that differ (push those by hand,
      above).

The database goes first because the web app is built for the schema it ships with: change the schema
in steps the running app survives (add a column before the app reads it, drop it a release after the
app stopped). `main`'s preview (`main.trappist.pages.dev`) and the pull request previews talk to the
production database too, so between releases they can be ahead of its schema.

The release pull request runs no CI (`ci.yml` and `tokens.yml` ignore its files, and a pull request
opened with the workflow's own token starts no workflow anyway); the user flows run in the release run
itself, before the deploy. A red flows job stops the deploy but not the tag: the tag and the GitHub
release are already there. Fix the flows and release again (the next patch), or delete the tag.

**Retry and rollback.** Actions → Release → **Run workflow** (from `main`), or:

```sh
gh workflow run release.yml -f tag=v1.4.0                       # deploy v1.4.0 again (a retry)
gh workflow run release.yml -f tag=v1.3.2 -f migrations=false   # roll back to v1.3.2
```

A **retry** after a failed run picks up where it failed: applied migrations are no longer pending, the
functions are deployed again, `production` moves forward or stays. A **rollback** deploys the older tag's
functions and moves `production` back to it (only a manual run may move it backwards), so Pages builds
the older web app. **Migrations only go forward**: run a rollback with `migrations` off (with it on, the
dry run fails before anything changes when the database has migrations the older tag does not know).
When a migration itself was the mistake, write a new one that undoes it and release that (a `fix:`).
For the web app alone, Pages has a one-click rollback (Workers & Pages → trappist → Deployments → ⋯ →
Rollback); the next release replaces it. Either way about one billed minute or none (docs/CI.md).

**What it needs (set up once):**

| Where | What |
| --- | --- |
| Settings → Actions → General → Workflow permissions | **Allow GitHub Actions to create and approve pull requests** on, so release-please can open its pull request. |
| Settings → Environments → **`production`** | Deployment branches: **`main`** only (a manual run from another branch is refused). No reviewers: merging the release pull request is the approval. |
| `production` → secret `SUPABASE_ACCESS_TOKEN` | A Supabase access token ("trappist release") of an account that manages the project. The CLI logs in to the database with a temporary role through it, so no database password is needed (`SUPABASE_DB_PASSWORD`, optional, is used instead when set). |
| `production` → secret `PRODUCTION_DEPLOY_KEY` | The private half of an SSH key whose public half is a **deploy key with write access** ("production branch deploy"). It moves `production`: the run's own `GITHUB_TOKEN` stays read-only, and GitHub refuses a `GITHUB_TOKEN` push that brings changed workflow files to a branch. |
| `production` → variable `SUPABASE_PROJECT_REF` | `mtgmjgogkmjhsdzsuegl` |
| Cloudflare Pages → trappist → Settings → Builds → Branch control | **Production branch: `production`**; previews for every other branch. |

Only the deploy job reads the environment's secrets; release-please has `contents`, `pull-requests` and
`issues: write` and nothing else; both run only in `fabkho/trappist`, never on a pull request. One deploy
runs at a time and none is cancelled. Versioning started at **1.0.0**: `main` when releases began
(`bootstrap-sha` in `release-please-config.json`, the `1.0.0` entry in `CHANGELOG.md`).

### Making an admin

Nobody can promote themselves, and the app has no button for the first admin. The organizer
signs up like any member, then someone with dashboard access promotes her from the SQL editor
(or `psql`), which runs without a member's token and is therefore trusted:

```sql
update public.accounts set role = 'admin'
where id = (select id from auth.users where email = 'organizer@example.com');
```

From then on her own account may promote others through the table (there is deliberately no "make
Orga" button in the app). The rule lives in
`supabase/migrations/20261001120000_admin_bootstrap.sql`: a role change is allowed for an admin,
for a request with no JWT (SQL editor, migrations) and for the `service_role` key; any request
carrying a member's or visitor's token is refused, even inside a security-definer function.

### Making the host (Gastgeberin)

The host is an admin with one more power: she may open a conversation with any member without a
connection ("Gratulieren", "Schreiben"); members see a small "Gastgeberin" next to her. There is
**at most one**, she **must be an admin**, and she is set **only server-side**, the same way as the
first admin — no grant covers `accounts.is_host`, and a guard refuses the change from any request
carrying a member's or admin's token:

```sql
-- Hand the role over (one statement: at most one host at any moment).
update public.accounts set is_host = (id = (select id from auth.users where email = 'host@example.com'))
where is_host or id = (select id from auth.users where email = 'host@example.com');
```

She needs a complete profile to write to anyone, she cannot be banned, and demoting her to member is
refused while she is the host. She needs **no weekends**: she is at all of them, so the wizard shows her one
line instead of her weekends, her profile completes without one, and members see "Bei allen Wochenenden
dabei, als Gastgeberin" instead of her weekends (any she has stay stored, unshown). Handing the role
over keeps her profile complete; from then on her weekends are the ones she has, like everybody's.
A member may block her like anybody else; the conversation is then gone for both, as with any block.

### Hiding an admin

An admin may hide her own profile from members without removing it: Einstellungen → Sichtbarkeit →
"Für Mitglieder sichtbar" (on by default). Useful for the owner's account, which completes a profile to
try the app with somebody and is hidden again once the app is public. Hidden (`accounts.hidden`, written only
by `set_profile_hidden(hidden)`) she reads like an unfinished profile to every member and every other
admin: not on the map, her sheet does not open ("Dieses Profil ist gerade nicht zu sehen."), nobody can
ask her to connect. She still sees everybody, but asks nobody to connect while hidden. What already exists
stays: her conversations keep working on both sides (Friends shows her name; her sheet does not open from
the chat), pending requests to or from her may still be answered or withdrawn, push is unchanged. The Orga
sees her as before, marked "verborgen", and the Protokoll lists each change.

Members get no switch (`admin_only`), and **the host cannot hide** (`host_cannot_hide`): members must
always reach her, so her settings show no switch either. Server-side the flag needs the admin role and
excludes the host (check constraints), so to demote a hidden admin or make her the host, show her first:

```sql
update public.accounts set hidden = false
where id = (select id from auth.users where email = 'organizer@example.com');
```

### Banning a member

`ban_member(id, reason)` (the Orga tab's "Sperren") locks the account without deleting anything and
blocks her address: she is invisible to everyone at once, every request her old token still makes is
refused by PostgREST's pre-request guard (`public.api_request_guard`, set on the `authenticator` role
for this database by the migration), GoTrue refuses her refresh and her next code
(`auth.users.banned_until`, a far-future time — GoTrue cannot read `infinity`), and her address may
not sign up again, also after her account is gone (`public.banned_emails`). `unban_member(id)`
reverses all of it. Nobody bans herself, the host, or the last admin.

### Invite links and QR codes

The QR code the Orga tab shows for an invite encodes `/sign-in?code=<CODE>` on the app's origin
(`inviteLink(code, origin)` in `web/app/data/admin.ts`); the sign-in screen takes the code from the
query (`inviteCodeFromQuery`) and prefills the invite field of the signup step with it.

## Layout

```
web/                  the app: Nuxt 4 SPA + PWA (the reference for every platform)
  app/pages/          screens
  app/data/           framework-free data layer (Supabase client, auth); Vitest drives it
  app/composables/    useBackend() and friends
  app/assets/css/     Tailwind entry + generated token theme
  tests/              Vitest against the local stack
  e2e/                Playwright flows: the critical journeys only
  scripts/            guide.spec.ts, the install guide's screenshots (`pnpm guide`)
ios/                  parked SwiftUI scaffold (XcodeGen), built out only if M7 says so
design/               tokens.json + Style Dictionary build (web CSS + Swift)
supabase/             migrations, seed, config, pgTAP tests
deploy/supabase/      the hosted project's Auth and database settings (`supabase config push`)
docs/                 CI.md (what runs when), DESIGN.md, MOTION.md, parity.md (behavioral reference)
```
