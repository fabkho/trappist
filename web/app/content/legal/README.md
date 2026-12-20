# Legal texts (#22)

`datenschutz.md`, `nutzungsbedingungen.md`, `impressum.md`: the texts behind `/rechtliches/<slug>`
(Einstellungen → Rechtliches, and the privacy link on the sign-up screen). `index.ts` bundles them
into the app with Vite's `?raw` import and `markdown.ts` reads them into blocks, so the pages are part
of the precached app and open **offline**, without a request.

## Status: final (#47, 2026-10-03)

`draft: false` for all three; no banner, no placeholder (`tests/legal.test.ts` fails if a final text
still has one). Owner's decisions:

- **Controller:** Nina Gülpen, Bergstraße 30a, 52525 Heinsberg, keepupwithnina@web.de (the details
  of her own published Impressum). **Fabian Kirchhoff** is named as the technical operator acting on
  her behalf, with technical access to the database (owner's choice "a": honest about who can see
  the data). No phone number.
- **Event name:** "Bookretreats with Nina", linked to https://bookretreats-with-nina.com.
- **Place search:** Photon is **not** used in production. With a Geoapify key, a failing Geoapify
  makes the search say it is unavailable; Photon only answers without a key (dev, CI). See
  `app/data/cities.ts`. So the Datenschutz names Geoapify alone.
- **Liability clause** in the Nutzungsbedingungen: kept as written (standard wording), no legal review.
- **Supervisory authority:** LDI NRW (Heinsberg is in NRW).

If any of the processors below changes, the Datenschutz changes with it, with a new `updated` date in
`index.ts`. Push notifications (#18) arrived on 2026-10-03: the section "Push-Benachrichtigungen" and the
sources below.

## Third parties named in the Datenschutz: checked 2026-10-03

Each statement was read on the provider's own page.

- **Geoapify**: imprint (https://www.geoapify.com/imprint/) names KEPTAGO LTD, Paphos, Cyprus (its
  copyright line still says "Geoapify GmbH"; the operator is KEPTAGO). Privacy policy
  (https://www.geoapify.com/privacy-policy/): EU business, hosted by Hetzner in EU data centres,
  stores request body, headers, IP and timestamp per API request (successful ones generally no longer
  than 24 h), fronted by Cloudflare (Bunny CDN for `.eu` calls; the app uses `api.geoapify.com`).
- **komoot / Photon**: no longer named; production never asks it (see above). Its public server's
  logging and retention were never confirmable (komoot's privacy policy does not mention it).
- **OpenFreeMap**: privacy policy (https://openfreemap.org/privacy/): Hyperknot Software Kft.,
  Hungary; no IPs in regular logs, IP logging up to 30 days during incidents; may use Cloudflare.
- **Supabase**: terms (https://supabase.com/terms) and privacy notice (https://supabase.com/privacy)
  name Supabase Pte. Ltd., 65 Chulia Street, Singapore (not "Inc."). The docs
  (https://supabase.com/docs/guides/security/gdpr-compliance, `/docs/guides/platform/regions`) list
  "Central EU (Frankfurt) eu-central-1" and say a project in a specific EU region keeps database,
  auth and storage there, while backups, logs and sub-processors can differ. The production project
  `trappist` (`mtgmjgogkmjhsdzsuegl`) is in `eu-central-1` (checked with `supabase projects list`).
  **DPA:** incorporated into the terms, nothing to sign ("The Parties agree to comply with the Data
  Processing Addendum, which is incorporated into this Agreement"); the DPA
  (https://supabase.com/legal/dpa) says acceptance has the effect of signing the SCCs (Module Two).
- **Resend** (sign-in mail, custom SMTP, #27): the DPA (https://resend.com/legal/dpa) names
  **Plus Five Five, Inc.**, 2261 Market Street #5039, San Francisco, CA 94114, USA; states EU-U.S.
  Data Privacy Framework certification (§11.1) and SCCs for ex-EEA transfers (§6.2, Module Two).
  All account data, email metadata and logs are stored in the US regardless of sending region
  (https://resend.com/docs/dashboard/domains/regions). Email and log data are kept 30 days
  (https://resend.com/security/gdpr).
- **Brevo** (the sign-in mail's fallback when Resend refuses, docs/plans/mail-fallback.md; added 2026-10-14):
  for customers in Germany the contracting party is **Brevo GmbH** (formerly Sendinblue GmbH),
  Köpenicker Str. 126, 10179 Berlin (supplemental terms, https://www.brevo.com/legal/termsofuse/); the
  DPA is part of the terms (Art. 28, SCCs and the EU-US Data Privacy Framework for transfers) and lists
  its infrastructure at OVH (France) and Google Cloud (Belgium) with further sub-processors in the US/EU.
  The privacy policy names Sendinblue SAS, Paris, for requests to Brevo as a controller. Only the address
  and the code mail reach Brevo, only on a send Resend did not make. Free plan: a Brevo footer in the mail.
  Not checked: how long Brevo keeps transactional logs (the text says nothing about it).
- **KLIPY** (the chat's and feed's GIF search, #68, replaces GIPHY; owner's decision, checked 2026-10-08;
  server-side since the composer-rail port, 2026-12-20): the privacy policy
  (https://klipy.com/support/privacy-policy) and the terms (https://klipy.com/support/terms-services)
  name **Kikliko, Inc.** ("KLIPY"), 505 Montgomery St. Ste 1100, San Francisco, CA 94111, USA; the
  policy names an EU representative (Art. 27 GDPR): Rickert Rechtsanwaltsgesellschaft mbH,
  Colmantstraße 15, 53115 Bonn. The API terms (https://klipy.com/support/api-terms) require visible
  KLIPY attribution and forbid caching or storing KLIPY content (thumbnails in the app excepted) and
  mixing its results with other sources; the integration requirements
  (https://docs.klipy.com/integration-requirements) say media loads must come from the end user's
  client and media is used from the URLs the API returns (not re-hosted), results keep KLIPY's order,
  and filtering is the Partner Panel's. Search requests now go through our authenticated Edge
  Function `klipy-gif` (supabase/functions/klipy-gif; secret **`KLIPY_API_KEY`**, never in the app):
  the phone sends the search words or topic, the page and the locale to our function, which asks
  KLIPY with `content_filter=high`, WebP only and no `customer_id`, member id, device id or share
  ping. A GIF message holds KLIPY's URL (`messages.media_url`), nothing is copied into our storage;
  the device still loads the preview and sent GIF media from `static*.klipy.com`, where KLIPY sees
  the member's IP address and device data and which GIFs she views (the Datenschutz says so). What
  reaches KLIPY from our server: the words or topic, the page and the locale. The app key stays
  server-side; `NUXT_PUBLIC_KLIPY_KEY` and the `customer_id` hash are gone. Legal basis in the text:
  legitimate interest (Art. 6 (1) f). **Open points for the owner:** (1) KLIPY's policy says data may
  be transferred outside the country and names no transfer mechanism (we did not find a DPF entry or
  SCCs; the policy says KLIPY collects the IP address, search terms and a history of viewed content,
  and "does not sell or share"); the text says "die Daten gehen in die USA" and that there is no
  processing agreement. Worth a lawyer's look, or a question to developers@klipy.com, before the
  production request. (2) The attribution assets (logo) are on a Google Drive folder linked from the
  docs that the build agent could not open: the picker shows the text "Powered by KLIPY" and the
  required placeholder "Search KLIPY"; swap in the logo when it is to hand.
- **Apple Books and Open Library** (the book search in the book lists, checked 2026-10-08): the Edge
  Function `books` asks both from our server; the phone talks to neither, and covers are streamed
  through the function. What reaches them: the words typed into a title field (Open Library gets the
  last word as a prefix, `Leg*`), the cover URLs of the suggestions, our server's address and Open
  Library's requested `User-Agent` (app name and the controller's email); never a member's IP, token,
  name or account. No DPA: neither receives personal data of members.
  - **Covers kept with the book** (2026-10-07; supersedes "covers are streamed through the function" for
    picked books): when a member picks a suggestion the function fetches its cover once from Apple's
    artwork CDN (`mzstatic.com`) or Open Library's covers and stores **our own copy** in the public Storage
    bucket `covers` (`books/<hash>.jpg`), which `books.cover` points at; nobody's phone talks to those hosts
    for a cover again. The file name is a hash of the source URL, so it names no member, and the same cover
    is one file for everybody; the bucket cannot be listed and only the service role writes to it. The one-off
    backfill (README, "Covers: backfill") does the same for books saved before. Same data flow as above: our
    server's address and the cover URL reach Apple/Open Library, never a member.
  - **TMDB** (themoviedb.org; the series and film search and the posters of "Lieblings-Serien & Filme",
    2026-10-12, supersedes the Apple TV / Wikipedia lookup below for everything picked from now on): the
    Edge Function `screens` asks `api.themoviedb.org` (`/search/multi`, `language=de-DE`, then `en-US`) with
    the v4 Read Access Token (function secret `TMDB_TOKEN`) for what she types, and fetches a picked
    poster once from `image.tmdb.org` (`w342`) into `covers` (`screens/<hash>.jpg`); the app's palette
    previews posters (`w154`) through the function, so no phone talks to TMDB. What reaches TMDB: the typed
    words, our server's address and the token; never a member. Operator: TMDB, Inc. (USA; the API terms
    are those at https://www.themoviedb.org/api-terms-of-use, read 2026-10-12). What they ask of us:
    **attribution**, the TMDB logo (less prominent than the app's) and the notice „This [application] uses
    TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.“ in the app
    (Einstellungen → Über die App, `settings.about`) and in the Impressum (the owner's first wording,
    „… uses the TMDB API but is not endorsed or certified by TMDB“, is the older one); **no cache of
    TMDB data older than six months** (1.C): every `screens` row from TMDB carries `tmdb_checked_at` and
    the function's `{refresh}` call (README, "Serien & Filme (TMDB)") asks TMDB again after 150 days,
    and forgets an entry TMDB no longer has; **no commercial use** without TMDB's written agreement (2): the
    app is free for the retreat's guests, which is not one of TMDB's examples, but TMDB decides; no use for
    training or recommending (matching compares what members named, not TMDB data). Stored per member:
    the TMDB id, kind, year, title and the poster path in `screens` (Datenschutz: „Serien- und
    Filmsuche (TMDB)“, „Titelbilder und Plakate“).
  - **Apple TV and Wikipedia** (posters of "Top 3 Serien & Filme", 2026-10-07; the lookup the prototype did in
    the browser): when a member saves her titles, the function asks Apple's iTunes Search API (`tvSeason`
    art) and Wikipedia's MediaWiki API (`de`, then the English article its language link names; page
    image) for each title nobody has asked for lately, copies the poster into `covers`
    (`screens/<hash>.jpg`) and remembers it by title in `screen_posters` (a title with none: asked
    again after a week). What reaches them: the title, our server's address and the `User-Agent`
    (app name and the controller's email, which Wikimedia's API etiquette asks for,
    https://www.mediawiki.org/wiki/API:Etiquette); never a member. Wikipedia: **Wikimedia Foundation, Inc.**,
    San Francisco. Open question for the owner: a lead image on Wikipedia is often a *non-free* film or
    series poster (fair-use in the article); copying it into our own storage and showing it in a private
    app is a use the licence of that image may not cover (Apple's tvSeason art and book covers carry the
    same kind of question). Nothing in the Datenschutz depends on it; it is a copyright call.
  - Apple: the iTunes Search API (https://performance-partners.apple.com/search-api) is Apple's;
    "limited to approximately 20 calls per minute (subject to change)", hence the function's answer
    cache and its rest after a 403/429. Apple's privacy policy (https://www.apple.com/legal/privacy/en-ww/)
    names Apple Distribution International Limited (Ireland) as controller for personal data of
    people in the EEA; the Datenschutz names Apple Inc. as the API's operator, since what it gets is
    our server's request, not a member's data. The Search API's documentation frames it as a way to
    promote store content (affiliates); Libellus, the owner's other app, uses it the same way.
  - Open Library: "a project of the non-profit Internet Archive" (https://openlibrary.org/about), a
    501(c)(3) in San Francisco. Its API guidelines (https://openlibrary.org/developers/api) ask for a
    `User-Agent` with the app's name and a contact email (then 3 requests a second instead of 1) and
    for caching; covers by cover id are not rate limited (https://openlibrary.org/dev/docs/api/covers,
    which also asks not to crawl them and appreciates a courtesy link).
    Author photos (r9-authors): `covers.openlibrary.org/a/olid/<OL key>-S|M.jpg?default=false`, derived from the stored
    `ol_key`, loaded lazily **by the phone itself** (unlike the book covers, which our function proxies): Open
    Library gets the IP address and device data. Named in the Datenschutz (Autorensuche). No CSP in the app.
- **Cloudflare** (Pages, hosting): Cloudflare, Inc., 101 Townsend Street, San Francisco, USA, the
  data importer in its customer DPA (https://www.cloudflare.com/cloudflare-customer-dpa/), which
  covers self-serve plans; EU-U.S. DPF certified (https://www.cloudflare.com/privacypolicy/), the DPA
  falls back to the SCCs (Module Two) should that lapse. Visitor metadata: mostly IP addresses, kept
  for a limited time (https://www.cloudflare.com/trust-hub/gdpr/).
- **Push services** (#18, checked 2026-10-03). Which service a browser uses, its operator and what it
  sees. Not confirmed on the providers' own pages, so not claimed in the text: the exact Apple host
  `web.push.apple.com` (Apple documents `*.push.apple.com`), what Apple stores and for how long, a push
  section in Chrome's or Firefox's current privacy notices.
  - **Apple:** Web Push on iOS/iPadOS uses APNs ("Web Push on iOS and iPadOS uses the same Apple Push
    Notification service that powers native push on all Apple devices",
    https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/); endpoints under
    `https://*.push.apple.com`, and "Safari doesn't support invisible push notifications … If you don't,
    Safari revokes the push notification permission for your site"
    (https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers).
    EEA data controlled by Apple Distribution International Limited, Ireland (https://www.apple.com/legal/privacy/en-ww/).
  - **Google:** Chrome's Web Push goes through Firebase Cloud Messaging, origin `fcm.googleapis.com`
    (https://developer.chrome.com/blog/web-push-interop-wins); FCM stores an undelivered message at most
    for its lifespan, 0 to 28 days (https://firebase.google.com/docs/cloud-messaging/customize-messages/setting-message-lifespan;
    the function asks for one day, `TTL: 86400`). EEA services: Google Ireland Limited
    (https://policies.google.com/privacy).
  - **Mozilla:** Firefox's push service is Autopush, endpoints `https://updates.push.services.mozilla.com/…`
    (https://mozilla-services.github.io/autopush-rs/http.html), operated by Mozilla Corporation
    (https://www.mozilla.org/en-US/privacy/firefox/). Firefox for Android relays through Firebase Cloud
    Messaging (https://firefox-source-docs.mozilla.org/dom/push/index.html), hence "leitet über Google weiter".
  - **Encryption:** RFC 8291 "provides confidentiality and integrity for messages sent from an application
    server to a user agent"; §7: "The timing and length of communication cannot be hidden from the push
    service" (https://www.rfc-editor.org/rfc/rfc8291). RFC 8030 §5.2: TTL "suggests how long a push message
    is retained by the push service" (https://www.rfc-editor.org/rfc/rfc8030).
  - The function sends only to these three services' hosts (`supabase/functions/push/payload.ts`); Edge's
    Windows push service is not used, so it is not named.
- **LDI NRW**: Landesbeauftragte für Datenschutz und Informationsfreiheit Nordrhein-Westfalen,
  Kavalleriestraße 2–4, 40213 Düsseldorf (https://www.ldi.nrw.de/impressum).

## Decision: one source, here, synced to bookretreats-with-nina.com (owner confirmed, #47)

#22 asks for the texts to be shared with the retreats' website (bookretreats-with-nina.com, Cloudflare
Pages project `bookretreats`; `bookretreats.de` in older notes) rather than kept twice. Options considered:

1. **Fetch them from the website at runtime.** Rejected: the pages must open offline, and a
   member must be able to read the privacy policy before she has an account, on a bad connection.
2. **Bundle a copy at build time from the website.** Possible later, but the website has no texts
   yet (`/privacy` and `/imprint` are placeholders).
3. **Keep the Markdown here as the one source, and let the website take it from this repo**
   (chosen). Plain Markdown (headings, paragraphs, `- ` lists, `**bold**`, `[text](url)`) renders
   unchanged on any static site.

How to sync once the texts are final:

1. The owner (or her lawyer) edits the three `.md` files here, replaces every `[…]` placeholder,
   sets `draft: false` and the day in `updated` in `index.ts`. A test (`tests/legal.test.ts`) fails
   while a document that is not a draft still contains a placeholder.
2. The website renders the same files (copy them on release, or point its build at this repo's
   `web/app/content/legal/`), so both say the same thing with the same "Stand".
3. The app picks the new text up with its next deploy; the service worker updates itself
   (`registerType: 'autoUpdate'`).

If the texts end up living on the website instead (its CMS), swap step 2 around: a small script
copies them into these files before a release. The app keeps bundling them either way, for offline.

## Format notes

- A line break inside a paragraph stays a line break (addresses), like GitHub comments.
- `[text](https://…)` is a link (opens in a new tab); `[something]` without a URL is a placeholder.
- Only `#`, `##`, `###` headings. The `#` heading is the document's own title.
