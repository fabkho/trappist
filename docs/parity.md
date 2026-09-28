# Parity checklist — iOS → Android

The iOS app is the reference. This file is what the Android port is built and checked against
(SPEC.md §8, M7). Every PR that adds or changes an iOS screen updates its entry here.

Rules for the port:
- Match iOS behavior exactly. No extra features, no redesign.
- Same names and folders: `Data/` → `data/`, `Domain/` → `domain/`, `UI/` → `ui/`; `FooViewModel`
  stays `FooViewModel`, `FooRepository` stays `FooRepository`.
- An entry is done on Android only when its Maestro flow passes against both apps.

## Entry template

```
### <Screen name>  (iOS: `UI/<path>.swift`)
Purpose: one sentence.
States: loading · empty · content · error (list what exists)
Actions → result: <action> → <what happens, incl. navigation>
Edge cases: offline, validation messages (exact German copy), limits
Accessibility IDs: <id>, <id>
Maestro flow: `maestro/<flow>.yaml`
- [x] iOS  - [ ] Android
```

## Screens

### Root placeholder  (iOS: `App/RootView.swift`)
Purpose: temporary launch screen until the auth flow lands; shows whether Supabase config is present.
States: config ok (`Backend: <host>`) · missing key (`Fehlt: <key> (Config/Secrets.xcconfig)`) · invalid URL (`Ungültige URL: <url>`)
Accessibility IDs: `root.configStatus`
Maestro flow: none (replaced by the welcome screen)
- [x] iOS  - [ ] Android (not ported; replaced before M7)
