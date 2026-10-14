# Samsung install warning „für ältere Android-Versionen entwickelt“ (r10)

Report 2026-10-14: Galaxy S23, Android 16, One UI 8.5 — installing the PWA showed „für eine ältere
Android-Version entwickelt … nicht sicher“. Pixel (Android 17) never does.

## Verdict

**Most likely cause: she used Samsung Internet (hypothesis 1). Not fixable from our side.** Not verified
on a device or emulator (no Samsung Internet APK / Samsung minting server in an emulator; skipped).

Evidence:

- Play Protect shows exactly this dialog („This app was built for an older version of Android and doesn't
  include the latest privacy protections“) when an APK's `targetSdkVersion` is too far below the current
  Android level. Source: Google, [Developer Guidance for Google Play Protect Warnings](https://developers.google.com/android/play-protect/warning-dev-guidance) („App Compatibility Too Low“).
- Every browser has its own WebAPK minting server ([web.dev, WebAPKs](https://web.dev/articles/webapks)).
  Chrome's targets a current SDK; Samsung Internet's apparently does not.
- Open, identical reports since March 2026, always „Samsung Internet → warning / blocked; same PWA in
  Chrome on the same device → fine“, across unrelated sites (the manifest is irrelevant):
  [SamsungInternet/support#123](https://github.com/SamsungInternet/support/issues/123) (latest comment
  2026-10-09, Galaxy S24 Ultra; Samsung's forum thread still unanswered: <https://forum.developer.samsung.com/t/detail?id=10205>),
  [Progressier help: „PWA installation on Samsung Internet is currently broken“](https://intercom.help/progressier/en/articles/14648382-pwa-installation-on-samsung-internet-is-currently-broken)
  (redirects Samsung Internet users to Chrome since 2026-03-09), [r/PWA thread](https://www.reddit.com/r/PWA/comments/1ruvnl9/anybody_having_issues_installing_pwas_from/).
  Large sites (x.com, uber, pinterest) are reportedly unaffected, likely via allow-listing/other paths.
- Why the Pixel is fine: it has no Samsung Internet; Chrome mints the WebAPK.

Hypothesis 2 (unknown source): same mechanism, not a separate cause. Hypothesis 3 (our manifest): ruled
out by reading `web/nuxt.config.ts` → `pwa.manifest`: `id`/`start_url`/`scope` `/`, `display: standalone`,
192/512 + maskable icons, `lang: de`, no `related_applications`/`prefer_related_applications`. It is valid
(and the Samsung reports show the warning for valid manifests). The manifest has no way to set the WebAPK's
target SDK, so no manifest change helps.

Caveat: the dialog text could also appear if she installed from a different browser with its own minter
(Edge, Opera, Firefox). Worth asking which browser she used; if it was Chrome, reopen this.

## Advice for members

„Bitte Bookretreats in **Chrome** öffnen (nicht in Samsung Internet) und dort über ⋮ → „App installieren“
hinzufügen. Hast du es schon über Samsung Internet installiert und die Warnung weggeklickt, ist die App
trotzdem dieselbe — sie funktioniert; wer sicher gehen will, deinstalliert sie und installiert sie neu über Chrome.“

## App changes

- **Done:** install guide (`docs/guide/anleitung.md` + `.html`, step 1) already said „Android: in Chrome öffnen“;
  now says explicitly „auch auf einem Samsung-Handy: Chrome, nicht Samsung Internet“ with the reason.
  The PDF must be rebuilt (`node ../docs/guide/build.mjs` from `web/`) before it is sent next.
- **Proposed, not implemented:** a small hint banner on the sign-in/first-run screen when
  `navigator.userAgent` contains `SamsungBrowser`: „Auf Samsung-Handys klappt die Installation am besten in
  Chrome. ⋮ → In Chrome öffnen.“ with dismiss (persist in localStorage). Cheap, member-visible, but only
  helps people who read it before tapping install; Samsung's own „Add to Home screen“ menu can't be
  intercepted. Decision for the owner.
- Samsung may fix their minting server; re-test on a Samsung device occasionally and drop the hint then.
