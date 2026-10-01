# Parity checklist — the behavioral reference

The **web app is the reference** (SPEC.md §2). This file, together with the Playwright flows in
`web/e2e/`, is what any native port is built and checked against (SPEC.md §8, M7). Every PR that
adds or changes a screen updates its entry here — describe behavior, not Vue code, so a port does
not have to read `.vue` files to know what a screen does.

Rules for a port, if one happens:
- Match the web behavior exactly. No extra features, no redesign. Native idioms are allowed where the
  platform demands them (navigation stack, sheets, haptics), and noted in the entry.
- Same names across platforms: `data/` repositories, stores ↔ ViewModels (`useMapStore` ↔ `MapViewModel`).
- IDs: the web `data-testid` is the native `accessibilityIdentifier` (`<screen>.<element>`).
- An entry is done on a platform only when its flow passes there (Playwright on web, Maestro native).

## Entry template

```
### <Screen name>  (web: `app/pages/<path>.vue`)
Purpose: one sentence.
States: loading · empty · content · error (list what exists)
Actions → result: <action> → <what happens, incl. navigation>
Edge cases: offline, validation messages (exact German copy), limits
IDs: <screen>.<element>, …
Flow: `web/e2e/<flow>.spec.ts`
- [x] Web  - [ ] iOS  - [ ] Android
```

## Screens

### Root placeholder  (web: `app/pages/index.vue`, iOS: `App/RootView.swift`)
Purpose: temporary launch screen until the auth flow lands; shows whether the Supabase config is present.
States: config ok (`Backend: <host>`) · missing value (`Fehlt: <key> (…)`) · invalid URL (`Ungültige URL: <url>`)
IDs: `root.configStatus`
Flow: `web/e2e/root.spec.ts`
- [x] Web  - [x] iOS  - [ ] Android (placeholder; replaced by the welcome screen)
