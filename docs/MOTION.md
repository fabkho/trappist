# Trappist — Motion Language: "Settling paper"

Things in Trappist don't fly or bounce; they **settle** — like a sheet of paper laid on a table, or
a pin touching a map. Motion explains where something came from and confirms you were heard.
Playfulness lives in exactly one place: people (avatars).

## Three laws
1. **Everything decelerates.** Ease-out only; nothing eases in.
2. **One spring per screen.** Only avatars may overshoot. Chrome, cards and sheets never bounce.
3. **Motion follows the finger.** Dragged things (sheet, map, swipe-back) use physics and inherit
   velocity; tapped things use fixed durations.

## Tokens
| Token | Value | Used for |
|---|---|---|
| `duration.quick` | 150 ms · easeOut | press feedback, chip toggle, switch, unread dot |
| `duration.standard` | 280 ms · easeOutCubic | push, sheet present, crossfades, button state |
| `duration.gentle` | 450 ms · easeOutQuint | map camera, cluster expand, onboarding step, reveals |
| `duration.exit` | 200 ms · easeIn | dismissals (faster than entrances) |
| `spring.avatar` | stiffness 400 · damping 22 · mass 1 | avatar pop, marker drop, constellation settle, badge |
| `spring.sheet` | stiffness 300 · damping 30 · mass 1 | bottom-sheet drag release |
| `stagger` | 40 ms, max 8 items | list rows / markers on first appearance |
| `ambient` | 2400 ms · easeInOut · loop | the single ambient animation (Breathe) |

## Vocabulary
- **Press** — scale 0.97 + 8 % ink overlay over `quick`; release via `spring.avatar` (avatars) or `quick` (rest).
  Buttons ("Andrücken", `AppButton`): also 1 px down, released over `standard` (easeOutQuint), held at least
  `quick`. No spinner on "Weiter": the wizard does not wait for the network.
- **Pop** — avatar tap on map: 1 → 1.08 → 1, `spring.avatar`, light haptic. Only avatars pop.
- **Drop** — markers arrive: opacity 0→1, translateY −12→0, `spring.avatar`, staggered by distance from map center (≤15; the rest appear instantly).
- **Settle** — sheets/cards present with translateY + opacity (`standard`, easeOutQuint); dismiss with `exit`.
- **Crossfade** — button state (Verbinden → Angefragt → Nachricht), tab switch, image load. Never re-layout; widths fixed.
- **Slide-through** — onboarding: outgoing fades and moves −24 px, incoming from +24 px, `gentle`; progress dot grows with `spring.avatar`. Mirrored on back.
- **Breathe** — own avatar in map empty state: scale 1→1.03→1, `ambient`.
- **Fly** — map camera, `gentle`; tapping a cluster zooms and expands children with Drop.
- **Arrive** — new chat message: opacity + translateY 8→0, `standard`; own messages also scale 0.96→1. Delivered tick crossfades.
- **Count** — badge number crossfades; badge scales 0.8→1, `spring.avatar`.
- **Shake** — form error: translateX ±6 px × 3, 300 ms total, error haptic. The only negative motion.

## Haptics
| Haptic | Trigger |
|---|---|
| light | avatar tap, chip select |
| medium | request sent, request accepted |
| success | "Ihr seid jetzt verbunden", profile saved |
| error | validation shake |
| selection | switch toggle, segmented change |

## Reduce Motion
Drop scales, springs, Drop stagger and Breathe. Keep crossfades. `gentle` → `standard`.

## Explicit non-motions
No shared-element transitions, parallax, skeleton shimmer (static blocks), tab-bar morphing,
confetti, or animated typing indicator beyond three dots fading.

## Implementation
**iOS:** SwiftUI animations (`withAnimation`, `.animation(_:value:)`, `.transition`) with the curves in
`ios/Trappist/UI/Theme/Motion.swift`; `DragGesture` for sheet physics; `sensoryFeedback` for haptics;
Liquid Glass (iOS 26+) or `.ultraThinMaterial` (below) for floating chrome only. Reduce Motion via
`@Environment(\.accessibilityReduceMotion)`.

**Android (port):** Compose `animate*AsState` / `AnimatedVisibility` with the same tokens.

Durations and springs live in `design/tokens.json` and are the only source — no inline numbers in
views. Easing curves are defined once per platform (`Motion.swift` on iOS).
