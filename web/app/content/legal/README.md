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

If any of the processors below changes (or push notifications arrive, #18), the Datenschutz changes
with it, with a new `updated` date in `index.ts`.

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
- **Cloudflare** (Pages, hosting): Cloudflare, Inc., 101 Townsend Street, San Francisco, USA, the
  data importer in its customer DPA (https://www.cloudflare.com/cloudflare-customer-dpa/), which
  covers self-serve plans; EU-U.S. DPF certified (https://www.cloudflare.com/privacypolicy/), the DPA
  falls back to the SCCs (Module Two) should that lapse. Visitor metadata: mostly IP addresses, kept
  for a limited time (https://www.cloudflare.com/trust-hub/gdpr/).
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
