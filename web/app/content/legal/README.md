# Legal texts (#22)

`datenschutz.md`, `nutzungsbedingungen.md`, `impressum.md`: the texts behind `/rechtliches/<slug>`
(Einstellungen → Rechtliches, and the privacy link on the sign-up screen). `index.ts` bundles them
into the app with Vite's `?raw` import and `markdown.ts` reads them into blocks, so the pages are part
of the precached app and open **offline**, without a request.

## Status: drafts

The real texts do not exist yet (bookretreats.de/privacy and /imprint are placeholders). These are
**drafts** written for this app, `draft: true` in `index.ts`, so every page shows the banner
"Entwurf, noch nicht rechtsverbindlich". Everything in square brackets is a placeholder for the owner
to fill in: `[Name der Betreiberin]`, `[Anschrift]`, `[E-Mail]`, `[E-Mail-Dienst]`,
`[Hosting-Anbieter, …]`, `[zuständige Aufsichtsbehörde]`, `[Name der Veranstaltung / bookretreats.de]`
and a few notes (`[Haftungsklausel juristisch prüfen lassen]`). The pages draw placeholders marked,
so a draft shows what is missing. Nothing in them names a real person or address.

What the Datenschutz draft states is how the app works today: Supabase in the EU (Frankfurt) for
database, sign-in and photos; Geoapify for the city search with Photon as the fallback; OpenFreeMap
for the map tiles; fonts bundled; no analytics, no tracking; export and deletion in the app (and
what deletion keeps: her messages anonymised as "Gelöschtes Mitglied", her reports without her name).
If any of that changes, the text changes with it.

## Third parties named in the Datenschutz draft: checked 2026-10-03

Each statement was read on the provider's own page; whatever could not be confirmed is a
`[prüfen: …]` placeholder in the draft.

- **Geoapify**: imprint (https://www.geoapify.com/imprint/) names KEPTAGO LTD, Paphos, Cyprus (its
  copyright line still says "Geoapify GmbH"; the operator is KEPTAGO). Privacy policy
  (https://www.geoapify.com/privacy-policy/): EU business, hosted by Hetzner in EU data centres,
  stores request body, headers, IP and timestamp per API request (successful ones generally no longer
  than 24 h), fronted by Cloudflare (Bunny CDN for `.eu` calls; the app uses `api.geoapify.com`).
- **komoot / Photon**: imprint (https://www.komoot.com/imprint) names komoot GmbH, Schönefeld,
  Germany. The komoot privacy policy (https://www.komoot.com/privacy) does not mention
  photon.komoot.io, and the Photon README only says the demo server is provided by komoot and may be
  throttled. Logging and retention of the public Photon server are unconfirmed: placeholder.
- **OpenFreeMap**: privacy policy (https://openfreemap.org/privacy/): Hyperknot Software Kft.,
  Hungary; no IPs in regular logs, IP logging up to 30 days during incidents; may use Cloudflare.
- **Supabase**: terms (https://supabase.com/terms) and privacy notice (https://supabase.com/privacy)
  name Supabase Pte. Ltd., Singapore (not "Inc."). The docs
  (https://supabase.com/docs/guides/security/gdpr-compliance, `/docs/guides/platform/regions`) list
  "Central EU (Frankfurt) eu-central-1" and say a project in a specific EU region keeps database,
  auth and storage there, while backups, logs and sub-processors can differ. Which region the
  production project uses, and whether the DPA is signed, cannot be read from outside: placeholder.

## Decision: one source, here, synced to bookretreats.de (owner, please confirm)

#22 asks for the texts to be shared with bookretreats.de rather than kept twice. Options considered:

1. **Fetch them from bookretreats.de at runtime.** Rejected: the pages must open offline, and a
   member must be able to read the privacy policy before she has an account, on a bad connection.
2. **Bundle a copy at build time from bookretreats.de.** Possible later, but bookretreats.de has no
   texts yet and its build is not ours.
3. **Keep the Markdown here as the one source, and let bookretreats.de take it from this repo**
   (chosen). Plain Markdown (headings, paragraphs, `- ` lists, `**bold**`, `[text](url)`) renders
   unchanged on any static site.

How to sync once the texts are final:

1. The owner (or her lawyer) edits the three `.md` files here, replaces every `[…]` placeholder,
   sets `draft: false` and the day in `updated` in `index.ts`. A test (`tests/legal.test.ts`) fails
   while a document that is not a draft still contains a placeholder.
2. bookretreats.de renders the same files (copy them on release, or point its build at this repo's
   `web/app/content/legal/`), so both say the same thing with the same "Stand".
3. The app picks the new text up with its next deploy; the service worker updates itself
   (`registerType: 'autoUpdate'`).

If the texts end up living on bookretreats.de instead (its CMS), swap step 2 around: a small script
copies them into these files before a release. The app keeps bundling them either way, for offline.

## Format notes

- A line break inside a paragraph stays a line break (addresses), like GitHub comments.
- `[text](https://…)` is a link (opens in a new tab); `[something]` without a URL is a placeholder.
- Only `#`, `##`, `###` headings. The `#` heading is the document's own title.
