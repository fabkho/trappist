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
- **Crossfade** — button state (Verbinden → Angefragt → Nachricht under Reduce Motion; otherwise Funkeln), tab switch, image load. Never re-layout; widths fixed.
- **Slide-through** — onboarding: outgoing fades and moves −24 px, incoming from +24 px, `gentle`; progress dot grows with `spring.avatar`. Mirrored on back.
- **Breathe** — own avatar in map empty state: scale 1→1.03→1, `ambient`.
- **Fly** — map camera, `gentle`; tapping a cluster zooms and expands children with Drop.
- **Arrive** — new chat message: opacity + translateY 8→0, `standard`; own messages also scale 0.96→1. Delivered tick crossfades.
- **Count** — badge number crossfades; badge scales 0.8→1, `spring.avatar`.
- **Shake** — form error: translateX ±6 px × 3, 300 ms total, error haptic. The only negative motion.
- **Funkeln** — the connect pill (`MemberConnect.vue`, `funkeln.ts`). The pill's accent is a disc larger
  than the pill, clipped by it, over the `surfaceHigh` ground of "Angefragt"; its labels lie on top of
  each other and *roll* (out: opacity → 0 and 18 px away over `standard` easeOutCubic; in: from 18 px the
  other side over `gentle` easeOutQuint). It starts on the tap; the request travels alongside.
  - *Ask* (Verbinden → Angefragt): the disc, centred on the finger, shrinks to a point over 640 ms
    easeOutCubic; "Verbinden" rolls up and out, "Angefragt" rolls in from below 200 ms later; from the
    tap, 140 ms in, seven ✦ (10–18 px, five `accent`, two `accentSoft`) rise fanned upward 70–124 px,
    45 ms apart, each over 1300 ms: flight easeOutQuint (there by 70 %, then 8 px further up), glint
    easeOutCubic (opacity 0 → 1 by 18 %, held to 55 %, out by the end; scale 0.3 → 1 → 0.6; a quarter
    turn of 20–36°).
  - *A yes* (Annehmen, or hers found while the sheet is open): the disc grows from 0 to cover the pill
    over 700 ms (`gentle` + 250) easeOutCubic — from the finger for Annehmen, from the middle for hers;
    "Nachricht" rolls in from below 180 ms in; 160 ms in, three small ✦ rise 50–58 px over 1100 ms.
  - *Take back* (after the question): no spark; the disc grows from the middle over 600 ms (80 ms late),
    "Angefragt" rolls down and out, "Verbinden" rolls in from above 160 ms in.
  - *Refused* (the request comes back refused, at any point): the sparks still in the air go out over
    `quick`; the disc comes back from where it went to full size over 550 ms; "Angefragt" rolls down,
    "Verbinden" rolls in from above 120 ms in; the sentence shows over the area. Every part starts from
    wherever it had got to, so nothing jumps.
  - Reduce Motion: a crossfade — the accent fades out or in over `standard`, the labels crossfade (in
    over `standard`, out over `exit`); no sparks, no roll, the pill does not sink.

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
confetti (Funkeln's few ✦ are not confetti: a handful, slow, rising and settling), or animated typing
indicator beyond three dots fading.

## Implementation
**iOS:** SwiftUI animations (`withAnimation`, `.animation(_:value:)`, `.transition`) with the curves in
`ios/Trappist/UI/Theme/Motion.swift`; `DragGesture` for sheet physics; `sensoryFeedback` for haptics;
Liquid Glass (iOS 26+) or `.ultraThinMaterial` (below) for floating chrome only. Reduce Motion via
`@Environment(\.accessibilityReduceMotion)`.

**Android (port):** Compose `animate*AsState` / `AnimatedVisibility` with the same tokens.

Durations and springs live in `design/tokens.json` and are the only source — no inline numbers in
views. Easing curves are defined once per platform (`Motion.swift` on iOS).
