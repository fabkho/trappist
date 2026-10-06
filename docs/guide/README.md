# The members' install guide (#29)

`anleitung.pdf` is the one file Nina sends to a new member, together with the invite code and the
QR — most likely over WhatsApp. Everything it is made of lives here.

| File | What it is |
|---|---|
| `anleitung.md` | the text, with the pictures referenced — read it in a diff, change wording here and in the HTML |
| `anleitung.html` | the sheet itself: the app's colours, the app's fonts, numbered steps |
| `anleitung.pdf` | what is sent (built from the HTML) |
| `build.mjs` | renders the HTML to the PDF |
| `img/` | the screenshots (`01…14` from the app, `20…22` the phone's own menus) and `00-icon.png`, the app icon for the cover (a copy of `web/public/apple-touch-icon.png`) |
| `fonts/` | Lora and Poppins, copied out of `web/node_modules/@fontsource`, SIL OFL (licences next to them) |

The page is **100 × 200 mm**, not A4. The guide is read on a phone, where a PDF viewer fits a page
to the screen: on A4 the type arrives at roughly 7 px, on this sheet at roughly 15 px, and a
screenshot of a phone screen fills a page the way it fills the phone. Page one is a cover, which is
also the thumbnail WhatsApp shows.

## Rebuilding the PDF

```sh
cd web            # that is where @playwright/test lives
node ../docs/guide/build.mjs
```

It prints how many of the phone screenshots are in and which are still placeholders.

## The three placeholders — what the owner has to do

Safari's and Chrome's own menus cannot be photographed by Playwright, so three pictures are still
missing. They stand in the guide as a marked box ("Screenshot folgt") with the file name under it:

| File to drop into `img/` | What to photograph |
|---|---|
| `20-in-safari-oeffnen.png` | the link opened inside WhatsApp's browser, with the menu that offers **„In Safari öffnen“** |
| `21-zum-home-bildschirm.png` | Safari's share sheet with **„Zum Home-Bildschirm“** visible |
| `22-app-installieren.png` | Chrome's ⋮ menu with **„App installieren“** |

Take them on a phone (a screenshot of the whole screen is right), name them exactly like that, put
them in `img/`, and run the build again — `build.mjs` swaps every placeholder whose file has
arrived for the picture, the caption comes from the placeholder's own line. Nothing else to edit.
A tall phone screenshot of about 800 px wide is plenty; crop away what is not the phone screen.

If a picture should be dropped instead of filled in, delete its `<div class="placeholder" …>` from
`anleitung.html` and the `> **Screenshot folgt:** …` line from `anleitung.md`.

## The app screenshots (`01…14`)

They come from `web/e2e/guide.spec.ts`, a Playwright run against the **local** stack that walks a
fictional member (Ida from Freiburg) through sign-in, the invite code, the mailed code, all seven
wizard steps and the done screen with its offer to switch notifications on, on an iPhone 13 viewport.
The run opens the app as from the home screen, on a phone that can do push (the browser's push side
is stood in for, `e2e/support/push.ts`), so the done screen shows the one-tap offer. It is skipped unless `GUIDE_SHOTS` is set, so a normal
`pnpm e2e` never writes here.

```sh
supabase start                                    # in the repo root, if it is not running
cd ~/code/trappist && supabase status -o env \
  | grep -E '^(API_URL|ANON_KEY)=' \
  | sed -e 's/^API_URL=/export NUXT_PUBLIC_SUPABASE_URL=/' \
        -e 's/^ANON_KEY=/export NUXT_PUBLIC_SUPABASE_ANON_KEY=/' > /tmp/guide-env.sh
cd web && source /tmp/guide-env.sh
GUIDE_SHOTS=$PWD/../docs/guide/img E2E_PORT=4424 NUXT_IGNORE_LOCK=1 \
  ./node_modules/.bin/playwright test e2e/guide.spec.ts --project=flows
node ../docs/guide/build.mjs
```

Two things in those pictures are dressed for the reader, and nothing else is: the address reads
`ida.b@beispiel.de` (the run itself uses a fixture address on the test domain, which the sweep
removes afterwards), and the invite field shows `STILLE26`, a weekend's code like the ones Nina hands
out, while the signup is made with a code the run created for itself, bound to the same seeded weekend
(„Die Stille des Waldes“) — so her weekend arrives with the code as it does for a member (#60), and
no seed code is used up. Both are in the spec, with the reason next to them.

If the app's wording changes, run the spec again and read the sentences in `anleitung.md` and
`anleitung.html` against `web/app/copy/*.ts` and `docs/parity.md`: every button name in the guide is
quoted from there.
