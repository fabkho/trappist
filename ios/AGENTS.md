# iOS app — rules for agents

Swift 6, SwiftUI, deployment target iOS 17, designed for iOS 26+. This app is the reference for a
later Android port (SPEC.md §8, M7), so every rule below exists to keep that port mechanical.

## Project
- The Xcode project is generated. Edit `project.yml`, then run `xcodegen` from `ios/`. Never edit or
  commit `Trappist.xcodeproj`.
- Dependencies only via Swift Package Manager in `project.yml`. Ask before adding one; every iOS-only
  library is extra work in the port.
- Build and test: `xcodebuild -project Trappist.xcodeproj -scheme Trappist -destination 'platform=iOS Simulator,name=iPhone 17' test`

## Architecture
- View → `@Observable` ViewModel (`@MainActor`) → Repository → `Backend.client`.
- Views render state and forward actions. No Supabase calls, no business rules in views.
- Repositories are the only place that talks to Supabase. Authorization lives in the database (RLS),
  not in Swift.
- Folders: `App/`, `Data/` (repositories, DTOs), `Domain/` (models, rules), `UI/<Feature>/`.
  Names must work unchanged in Kotlin (`ProfileRepository`, `MapViewModel`).

## UI
- Colors, spacing, radii, type sizes, durations: only from `Tokens` (generated from
  `design/tokens.json`, never edited by hand). Text via `.textStyle(_:)`, animation via `Motion`.
- iOS 26 APIs (Liquid Glass etc.) behind `if #available(iOS 26, *)` with a plain fallback, see
  `UI/Components/Surface.swift`.
- Every interactive element gets an `accessibilityIdentifier` (`<screen>.<element>`, e.g.
  `signIn.emailField`). Maestro flows use them for the parity check.
- Copy is German, "du" form.

## Definition of done for a screen
1. Works on the simulator against the local Supabase stack.
2. Repository behavior covered in `TrappistTests/` against the local stack where it touches data.
3. Entry in `docs/parity.md` (states, actions, edge cases, exact error copy, accessibility IDs).
