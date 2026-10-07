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
its private half was never committed) and stand in for the browser's push side. A real phone needs HTTPS: test
on a Pages preview against production, see below.

### GIFs locally

The GIF picker needs the Edge Function `gifs` served. `functions serve` serves `push` too, so one secrets
file covers both: the push lines above plus the GIPHY ones. For the tests, point it at the stub
`tests/gifs.test.ts` starts on port 54398 while it runs:

```sh
cp /tmp/trappist-push-local-secrets /tmp/trappist-media-local-secrets
cat >> /tmp/trappist-media-local-secrets <<'SECRETS'
GIPHY_API_KEY=local-test-key
GIPHY_API_BASE=http://host.docker.internal:54398
GIPHY_MEDIA_BASE=http://host.docker.internal:54398
SECRETS
supabase functions serve --env-file /tmp/trappist-media-local-secrets
```

With that served, `pnpm test` runs `tests/gifs.test.ts` against it (search, preview, send, the refusals);
without it that part is skipped and says so. To browse real GIFs in the app instead, use your own beta key
and leave out the two `_BASE` lines. The Playwright flow (`e2e/chat-media.spec.ts`) stubs the function in the
browser and needs nothing served. `supabase functions serve` takes the place of the stack's own
edge-runtime container; after stopping it, `supabase start` brings that back.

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

With that served, `pnpm test` runs the function part of `tests/books.test.ts` (query, ranking, a failing
source, covers, who may ask, keeping a cover and a poster, the backfill); without it that part is skipped and says so. The Playwright flow
(`e2e/book-search.spec.ts`) stubs the function in the browser. Without the function served at all the
fields work as before, just without suggestions.

### Design tokens

`design/tokens.json` is the single source for colors, spacing, radii, type and motion. After editing
it: `cd design && pnpm install && pnpm tokens`, which rewrites `web/app/assets/css/tokens.generated.css`
(a Tailwind v4 `@theme`) and `ios/Trappist/UI/Theme/Tokens.generated.swift`. Never edit the generated
files; CI checks they match.

What CI runs and when (and how many Actions minutes that costs): [docs/CI.md](docs/CI.md).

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
(fabkho/libellus#18). Nothing here needs a secret in the repo.

| Piece | Where | Notes |
|---|---|---|
| App | Cloudflare Pages project `trappist` | GitHub integration: `main` → production, every PR → a preview (`<hash>.trappist.pages.dev`, with a comment on the PR) |
| Database, auth, photos | Supabase project `trappist` (`mtgmjgogkmjhsdzsuegl`), org "bookretreats", `eu-central-1` | Free plan, kept awake by `.github/workflows/keepalive.yml` (repo variables `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`) |
| Sign-in mail | Resend, domain `bookretreats-with-nina.com` (region Ireland) | Sender `Bookretreats <login@bookretreats-with-nina.com>`, custom SMTP in Supabase |
| Domain | Cloudflare zone `bookretreats-with-nina.com` | `app` CNAME → `trappist.pages.dev` (proxied) |
| City search | Geoapify, project "trappist" | Key restricted by Allowed HTTP Origins |

**Pages build settings:** root `web`, command `pnpm build`, output `dist` (Nitro's Cloudflare Pages
preset writes there on Pages, not to `.output/public`), no Wrangler config. Environment variables,
the same for Production and Preview: `NODE_VERSION=24`, `NUXT_PUBLIC_SUPABASE_URL`,
`NUXT_PUBLIC_SUPABASE_ANON_KEY`, `NUXT_PUBLIC_GEOAPIFY_KEY`, and once push is enabled (below)
`NUXT_PUBLIC_VAPID_PUBLIC_KEY`. All of them are public by design (they ship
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

**Production: enabling GIFs.** The chat's GIF picker asks our Edge Function `gifs`, never GIPHY directly.
Until it is deployed with a key the picker says GIPHY is not answering; photos work without it.

1. Get a GIPHY API key (https://developers.giphy.com/dashboard/, an "API" app, not the SDK). A new key is a beta
   key (limited requests an hour); apply for a production key from the dashboard once the picker runs, with
   screenshots showing the "Powered by GIPHY" mark. Mention that searches and trending go through our server
   on purpose (privacy), not from the client as GIPHY's docs suggest.
2. `supabase secrets set --project-ref mtgmjgogkmjhsdzsuegl GIPHY_API_KEY=…` (you type it; not in the repo).
3. `supabase db push` (the migration `20270112120000_chat_media.sql`: the `chat-media` bucket, its policies,
   `send_media`).
4. `supabase functions deploy gifs --project-ref mtgmjgogkmjhsdzsuegl` (`verify_jwt = true` from
   `supabase/config.toml`; the function also checks that she is a member and not banned).
5. On a phone: open a chat → "GIF", search, send; the other side sees it, the inbox says "GIF".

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

**Migrations** are pushed by hand, never by CI, and never with the seed:

```sh
supabase login
supabase link --project-ref mtgmjgogkmjhsdzsuegl
supabase db push --dry-run   # read the list first
supabase db push
```

A migration that changes the ban guard (`pgrst.db_pre_request`) needs
`notify pgrst, 'reload config';` in the SQL editor afterwards.

**Auth and database settings** live in `deploy/supabase/config.toml`, the hosted project's own small
config (site URL, redirect URLs, confirmations on, six-digit codes valid an hour, the two German
templates from `supabase/templates/magic_link.html`, copied to `deploy/supabase/templates/` because the CLI
refuses paths outside its workdir (CI checks the copy is identical), SMTP, 100 mails an hour, SSL enforced). It
declares only what it means to manage; `config push` leaves everything else alone:

```sh
supabase config diff --workdir deploy --project-ref mtgmjgogkmjhsdzsuegl
supabase config push --workdir deploy --project-ref mtgmjgogkmjhsdzsuegl
```

The SMTP password (the Resend key) is not in the file: with `RESEND_SMTP_KEY` unset, `push` reports
it "not set" and keeps the hosted one. It was put there by Resend's Supabase integration. Turning on
SSL enforcement restarts the database (about two minutes).

**Mail DNS** (zone `bookretreats-with-nina.com`): DKIM at `resend._domainkey`, SPF and the bounce MX
on `send.` (Resend's envelope domain), `_dmarc` at `v=DMARC1; p=none;` (raise to `p=quarantine`
after a few clean weeks), and `v=spf1 -all` on the apex, which sends no mail itself. The website's
"Coming Soon Gate" redirect rule in that zone matches only the apex and `www`, so `app.` is not
caught by it.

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
stays: her conversations keep working on both sides (the inbox shows her name; her sheet does not open from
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
docs/                 CI.md (what runs when), DESIGN.md, MOTION.md, parity.md (behavioral reference), Stitch export
```

The Expo client that came before is on branch `archive/expo`.
