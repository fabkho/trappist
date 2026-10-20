# Bookretreats — Motion Language

Bookretreats moves the way Libellus does (fabkho/libellus, `docs/MOTION.md`; port plan step 3):
quietly. Things arrive softly and leave quickly, nothing bounces, nothing moves for its own sake.
Every duration and curve is a token in `design/tokens.json` (`duration.*`, `easing.*`, and the
named exceptions in `expressive.*`), exposed as `--duration-*`, Tailwind's `ease-*` and
`--expressive-*`; no other value is written anywhere (`web/tests/motion.test.ts` holds the app to it).

The system covers most of what moves. A few expressive moments may break its laws — the map's
marker drop, a face's pop, its breathing while she is alone, and Funkeln on Verbinden and
Annehmen — but only as the named [Exceptions](#exceptions) below, with tokens of their own.

## Laws

1. **Arrive slow, leave fast.** Entrances use `standard` or `sheet` easing at their duration;
   exits use `exit` easing and a shorter duration.
2. **Move only what changed.** A sheet slides, the page under it does not; the tab dot fades, the
   tab bar stays.
3. **Follow the finger.** Anything that can be swiped follows the drag 1:1 and either lets go
   (dismiss) or springs back with its own enter curve.
4. **State before motion.** With Reduce Motion, every transition finishes at once; the state still
   changes.

## Tokens

| Token | ms | Easing | Used for |
|---|---|---|---|
| `instant` | 100 | `standard` | Press feedback: a button scales to 0.97 |
| `quick` | 150 | `standard` | Small state changes: a tab lighting up, the switch, a field's rule, a chip, a segment |
| `standard` | 250 | `standard` | Crossfades, things arriving, a message arriving, the push to a screen, a Reveal opening |
| `exit` | 200 | `exit` | Anything small leaving; back from a pushed screen (on the `standard` curve) |
| `sheet` | 380 | `sheet` | A sheet or a dialog rising, its scrim fading in; the member sheet moving between its detents |
| `sheetExit` | 260 | `exit` | A sheet or a dialog falling away |
| `overlay` | 340 | `standard` | Chrome growing into an overlay (Libellus' search morph; none in Bookretreats yet) |
| `overlayExit` | 240 | `standard` | The overlay turning back |
| `keyboard` | 250 | `keyboard` | What rides on the iOS keyboard: a sheet's field, the composer (step 4) |
| `caret` | 1100 | steps | One blink of a drawn caret (the code input) |
| `wave` | 1600 | `wave` | One swell of the loading wave |
| `gentle` | 450 | `gentle` | Bookretreats: the map's camera flying (a cluster opening, Zu meinem Ort, the filter) |

| Easing | Curve | Character |
|---|---|---|
| `standard` | `cubic-bezier(0.2, 0, 0, 1)` | Fast out of the gate, long soft landing |
| `exit` | `cubic-bezier(0.4, 0, 1, 1)` | Accelerates away |
| `sheet` | `cubic-bezier(0.32, 0.72, 0, 1)` | The iOS sheet curve |
| `keyboard` | `cubic-bezier(0.1, 0.76, 0.55, 0.9)` | Close to the iOS keyboard's own spring |
| `wave` | `cubic-bezier(0.45, 0, 0.55, 1)` | An even swell up and down, for a loop with no edge to catch the eye |
| `gentle` | `cubic-bezier(0.22, 1, 0.36, 1)` | Bookretreats: the camera's long glide (easeOutQuint) |

Transitions Tailwind writes without their own duration and curve (`transition-colors`,
`transition-opacity`) run on `quick` and the `standard` curve (`main.css`).

Swift gets the same values (`Tokens.Duration`, `Tokens.Easing` as `TimingCurve`,
`Tokens.Expressive`; `ios/Trappist/UI/Theme/Motion.swift`).

Code that animates with the Web Animations API reads the durations back from the CSS variables
(`durationToken`, `easingToken`, `parseDuration` in the UI layer's `utils/motion.ts`) in either
unit: the source writes milliseconds, but the built stylesheet is minified to the shortest form
(`--duration-standard: .25s`). Read as a bare number that was a quarter of a millisecond, and
every such motion jumped to its end in the built app while the dev server showed it running —
the map read its durations that way until step 3 (`web/tests/motion.test.ts`, `ui-motion.test.ts`).

## Named motions

- **Press.** Buttons (`UiButton`, `AppButton`, the connect pill) scale to 0.97 over `instant`
  while the finger is on them, and come back the same way; no colour flash. Rows darken to
  `fillStrong` while pressed. Safari on iOS applies `:active` only under a touch listener: one
  passive no-op `touchstart` on the document does it (the UI layer's `plugins/touch-active.client.ts`).
- **Tab.** The page swaps without a transition (tabs are places, not a sequence). The new tab's
  icon goes full ink and its accent dot fades in over `quick`; the old one recedes. The tab already
  showing, tapped again, scrolls smoothly to its top (at once with Reduce Motion) (`UiTabBar`,
  the shell in step 4).
- **Push.** A screen pushed from another — Einstellungen, Blockiert, Konto löschen, Profil
  bearbeiten and its sections, the chat from Inbox, the Orga's screens under the Übersicht — fades
  in as the screen left fades out (one's opacity the other's complement) and rises `md` into place
  over `standard`. Back (the round button, which always goes up to the parent, or the system's)
  plays it the other way over `exit` on the `standard` curve: the screen fades out and sinks `md`,
  the one under it fades in. The tab bar does not move; where only one side has it (the chat has
  none) it comes or goes with the page. Which way a change goes is its path: down a path is a push,
  up it a back (`utils/push.ts`; a page whose path does not lie under its parent's names it,
  `pushParent`: Konto löschen and Rechtliches under Einstellungen); everything else — one tab to another, a query (`?mitglied=`),
  the way in, two different trees (the chat opened from the member sheet on the Karte) — changes
  at once. Built on the View Transitions API, as Libellus' push to the Profile
  (`plugins/push-transition.client.ts`, the names in `main.css`): two fixed states and a crossfade
  need nothing more, and a second tap mid-way simply completes it. A Back the browser animates
  itself (iOS Safari's edge swipe) gets nothing on top; Reduce Motion, or a browser without the
  API, just changes the page. A push with a flight (a face flying into the chat's head) would be
  Web Animations, interruptible, as Libellus' push to a book; none yet.
- **Sheet.** Rises from below the screen edge (`translateY(100%)` → 0) over `sheet` with the
  `sheet` curve; the scrim fades in alongside. Leaves over `sheetExit` with `exit`. Swipe down on
  it: it follows the finger, and closes when dragged more than 80 px or flicked faster than
  0.5 px/ms, otherwise it settles back (`UiSheet`, `useSwipeDown`). The member sheet keeps Vaul
  for its two detents (medium shows the head over the footer, large shows everything): it rises
  over `sheet` from below to wherever its detent is (Web Animations, every time it appears),
  moves between detents over `sheet`, and falls away over `sheetExit` from wherever the finger
  let go; a drag released more than 35 % of medium's height below medium closes it, a shorter
  one settles back (`components/member/detents.ts`). The footer stands still while the sheet
  moves under it. While a finger holds it (on the grabber or in the content) nothing eases: the
  sheet, the footer and the scrim are where the finger puts them, frame by frame (`vaul-dragging`,
  `member-touching`); the curves play only after it lets go. Opened for another member while it is open, the content crossfades over
  `standard`. The simple sheets still on Vaul (the GIF picker, Nummer teilen, Melden, the legal
  sheet) run on the same tokens (`main.css`) until they move to `UiSheet` (steps 4 and 5).
- **Dialog.** The confirmations at the foot of the screen (Blockieren und Melden's actions, the
  Orga's ban and its confirmations, `UiConfirm`) rise and leave like a sheet, over their scrim.
- **Overlay.** A photo opened in the chat fades in over `standard` and out over `exit`.
- **Avatar grows into the photo.** On a profile (Mein Profil, the member sheet) the round face itself grows until
  it fills the screen (`UiMediaViewer`): over `overlay` on the `standard` curve the circle opens into the whole
  picture (corners from a full circle to the viewer's radius, size and place continuously), the picture itself
  only ever scaled evenly, from the avatar's cover crop out to the full frame, so nothing jumps at the end. The
  veil and the close button fade in over `standard`. Closing (the button, Esc, a tap) shrinks it back into the circle over
  `overlayExit`, the veil fading over `exit`; the face is measured again then, so it lands exactly on it even if the
  sheet or the page moved meanwhile. A swipe down pulls the picture and thins the veil with the finger, and on release the
  picture shrinks home from where it was let go. Closing mid-opening plays the opening backwards. Reduce Motion, or a face
  that is gone or off screen: a plain cross-fade (`standard` in, `exit` out).
- **Swap.** A new grid of the same sheet (the GIF picker's topic chips, a search) crossfades over `standard`: the old one leaves while the new one comes in, and the one on screen stays up until the new one is in. Nothing is cleared in between; only the very first open shows a skeleton.
- **Sheet on the keyboard.** A sheet, a dialog (`UiConfirm`) or the search palette whose field has
  the iOS keyboard rides up on it over `keyboard` with the `keyboard` curve, and its focused field
  scrolls into view (`useKeyboardViewport`). The page under it holds still: iOS's own pan to the
  field is stopped (`pin`; the base's Storybook, `UiChatThread`), so nothing jumps when the keyboard comes or
  goes. On Android the page itself shrinks to the keyboard (`interactive-widget=resizes-content`)
  and nothing is animated by us. The chat screen's bottom stands on the keyboard and follows it at
  once (the thread keeps its newest message in view); it moves with the keyboard only, never with
  a scroll.
- **Reveal.** Something that was not there until it had something to say opens its room and fades
  in over `standard`, so what sits under it glides down instead of jumping; it closes over `exit`
  (`UiReveal`; „Von dir angefragt“ unfolding in Friends, step 4). Clipped only while it moves.
- **A list changes.** A request accepted or declined, a conversation that arrives or goes: the
  row that leaves fades over `exit` while its room closes over `standard`, so the ones after it
  slide up and the page shortens as smoothly; one that arrives opens its room and fades in over
  `standard`; rows that only change places move there over `standard` (`UiListMotion`, Inbox).
  Interruptible: an item reverses from the height it has.
- **A message arrives.** A new message in the chat rises `sm` and fades in over `standard`; her
  own also grows from 0.96, out of the corner it comes from.
- **Reactions.** The reaction bar over a bubble rises `xs` and grows from 0.92 out of its side over
  `standard`, and leaves over `exit` (shrinking a little, fading). A reaction pill on a bubble's corner
  grows in from 0.6 over `standard` and shrinks away over `exit`. Nothing else in the thread moves for
  either. A double tap's ❤️ pops over the bubble: from 0.6 to full size and fading in, resting, then fading
  away a little larger (1.15), one animation over `gentle` on the `standard` curve (`heart-pop`, no overshoot).
  Reduce Motion: they are simply there; the heart is not seen.
- **Quote.** A tap on the quote inside a bubble jumps to the message it answers and rings it once: a 2 px
  `accent` ring 2 px off the bubble, held, then widening to 6 px and fading away over `gentle` on the `standard`
  curve (`quote-flash`, ChatMessage). Reduce Motion: the ring is not animated (it would be 1 ms with `both`, i.e.
  gone before it is seen); it simply stands in the accent while the message is marked. The jump itself is at once
  (`scrollIntoView` straight there) with or without motion.
- **A message that answers.** The bubble follows the finger 1:1 while it is pulled to the right (no transition then —
  it is the finger's), slowed to a third past the answer's threshold and capped; let go, it settles back over `quick`
  on the `standard` curve. The reply arrow at the left of the row fades in and grows with the pull (0.7 → 1) on the
  same curve, and takes the accent once letting go would answer. Nothing else in the thread moves.
- **Arrive.** What takes a placeholder's place once its data has come fades in and rises the last
  `xs` over `standard` (`arrive`, `useArrival`).
- **Loading.** Where a screen stands in its final shape while it loads, its placeholders breathe
  in one slow wave (`skeleton wave`, `UiSkeleton`, over `wave` on the `wave` curve), each a little
  behind the one before. Today's loading blocks stand still; the rebuilt screens take the wave
  (port plan, polish).
- **Switch.** The knob slides over `quick`, the track's colour with it.
- **Segment.** The chosen segment (the Orga's filters) lights up over `quick`.
- **Caret.** The caret in the code input blinks in steps over `caret`, like a text caret.
- **Wizard step.** The next step (its profile preview and its sheet) comes in from the side it lies
  on, `lg` away, fading in over `standard`; the step left goes the other way over `exit`. The
  current progress dot stretches into its bar over `standard`, without overshoot.
- **Search palette.** The book search's palette (Libellus' search palette, without its morph out of
  the tab bar; `UiSearchPalette`) rises `lg` and fades in over `sheet` with its veil, leaves over `sheetExit`,
  rides on the keyboard over `keyboard` and follows a drag down 1:1. As in Libellus, the query takes the
  focus first, with the palette fully shown, and the opening plays after (Web Animations): a field that takes
  the iOS keyboard inside a transparent layer leaves that layer's list dead under the finger (r10). A close
  mid-opening plays back from where the opening was, and the other way round. Reduce Motion: a cross-fade
  over `standard`.
- **A book onto the shelf.** On Mein Profil a „+“ on her shelf opens the book search right there; the
  book she picks takes its place on the shelf at once. The suggestion's cover flies from its row in the
  leaving palette into that place over `sheet` on the `sheet` curve (a copy of it, above the palette and
  its veil, growing from the row's size to the shelf's), while the places after it on that shelf (the
  „+“) move aside over `standard`. Once it has landed, the place under it — its title, its label, the cover's
  light — fades in over `standard`, and the copy goes. A title taken as typed has no cover to fly: its
  place arrives instead (fades in and rises `xs` over `standard`). Our server's copy of the cover replaces
  the suggestion's a moment later, loaded before it is shown, so the swap goes unseen
  (`components/profile/shelfFlight.ts`).
- **Tab bar away.** The floating tab bar slides away while the member reads down and comes back on
  a short scroll up, at the top and at the end of the page: away over `exit`, back over `standard`
  (`UiTabBar`, `useHideOnScroll`; the shell takes it in step 4). It only makes way where there is
  something to read for it: a page that scrolls less than `MIN_END_PX` (640, about one screen of
  the phone) past the fold keeps it, however far down she is.
- **Camera.** The map's camera flies over `gentle` on the `gentle` curve: a cluster tapped opens
  into its faces, Zu meinem Ort, the room the chrome leaves changing.
- **Hover.** With a mouse (only where the device hovers), rows take the `fill`, pills deepen by it.
  No transition beyond the existing ones.
- **Theme.** Switching Papier and Blau changes the colours at once; the switch's knob slides over
  `quick`.

## Exceptions

The moments that may break the laws, each with tokens of its own in `expressive.*` and nowhere
else. They are part of the system: a new one comes in here first, as a named token, never as a
value in a component.

- **Drop.** Faces arrive on the map: opacity 0 → 1 and 12 px down into place on the avatar spring
  (`expressive.avatarStiffness` 400, `avatarDamping` 22, mass 1, drawn as a CSS `linear()`
  easing; it overshoots a little and settles), staggered by their distance from the centre of the
  map, `expressive.dropStep` (40 ms) apart; only the first 15 drop, the rest appear at once
  (`components/map/drop.ts`). Without CSS `linear()` the drop decelerates on `gentle`.
- **Pop.** A face tapped on the map swells to 1.08 on the `standard` curve over `standard` and
  settles back on the avatar spring, overshooting a little.
- **Breathe.** Her own face on the map while she is alone there: scale 1 → 1.03 → 1 over
  `expressive.breathe` (2400 ms) on the `wave` curve, looping. The one loop besides the loading wave.
- **Funkeln.** The connect pill (`MemberConnect.vue`, `funkeln.ts`). The pill's accent is a disc
  larger than the pill, clipped by it, over the ground of "Angefragt"; its labels lie on top of
  each other and *roll* (out: opacity → 0 and 18 px away over `standard` on `expressive.glint`;
  in: from 18 px the other side over `expressive.rollIn` (450) on `expressive.flight`). It starts
  on the tap; the request travels alongside.
  - *Ask* (Verbinden → Angefragt): the disc, centred on the finger, shrinks to a point over
    `expressive.drain` (640) on `glint`; "Verbinden" rolls up and out, "Angefragt" rolls in from
    below 200 ms later; from the tap, `expressive.sparksDelay` (140) in, seven ✦ (10–18 px, five
    `accent`, two `accentSoft`) rise fanned upward 70–124 px, `expressive.sparkStagger` (45)
    apart, each over `expressive.sparks` (1300): flight on `flight` (there by 70 %, then 8 px
    further up), glint on `glint` (opacity 0 → 1 by 18 %, held to 55 %, out by the end; scale
    0.3 → 1 → 0.6; a quarter turn of 20–36°).
  - *A yes* (Annehmen, or hers found while the sheet is open): the disc grows from 0 to cover the
    pill over `expressive.fill` (700) on `glint` — from the finger for Annehmen, from the middle for
    hers; "Nachricht" rolls in from below 180 ms in; `expressive.answerDelay` (160) in, three small
    ✦ rise 50–58 px over `expressive.answerSparks` (1100).
  - *Take back* (after the question): no spark; the disc grows from the middle over
    `expressive.takeBack` (600), 80 ms late, "Angefragt" rolls down and out, "Verbinden" rolls in
    from above 160 ms in.
  - *Refused* (the request comes back refused, at any point): the sparks still in the air go out
    over `quick`; the disc comes back from where it went to full size over `expressive.refuse`
    (550); "Angefragt" rolls down, "Verbinden" rolls in from above 120 ms in; the sentence shows
    over the area. Every part starts from wherever it had got to, so nothing jumps.
  - The offsets within the choreography (when a label starts rolling in) are its shape, written
    once in `funkeln.ts` (`CUE`) and here.
  - Reduce Motion: a crossfade — the accent fades out or in over `standard`, the labels crossfade
    (in over `standard`, out over `exit`); no sparks, no roll.

## Haptics

| Haptic | Trigger |
|---|---|
| light | avatar tap, chip select |
| medium | request sent, request accepted |
| success | "Ihr seid jetzt verbunden", profile saved |
| error | validation |
| selection | switch toggle, segmented change |

On the web the UI layer's `utils/haptics.ts` gives one (`tick()`: Android's vibration, iOS
Safari's switch); today's screens do not call it yet. Haptics are not motion, so Reduce Motion
does not silence them.

## Reduce Motion

`prefers-reduced-motion: reduce` sets every transition and animation to 1 ms (the UI layer's
`ui.css`, and `main.css` / `MemberSheet.vue` against Vaul's own `!important`), so sheets, dialogs,
lists, a Reveal and a pushed screen appear and disappear in place, the caret stops blinking and
her face stops breathing. Nothing depends on an animation finishing. The motions played with the
Web Animations API, which the CSS rule does not touch, cross-fade in place instead: the member
sheet's arrival (over `standard`), a face arriving on the map, Funkeln (see above), and a book onto the
shelf (its place fades in where it is; nothing flies or moves aside). The map's
camera flies over `standard` instead of `gentle`, without the drop's stagger; a face does not pop.
The tab bar away does not hide at all: a bar that pops in and out in place is more motion than one
that stays. The push is not played at all (the page simply changes). The loading wave stands still.

## Non-motions

No parallax, no bouncing or overshoot outside the Exceptions, no skeleton shimmer, no page
transitions between tabs, no animated theme change, no confetti (Funkeln's few ✦ are not confetti:
a handful, slow, rising and settling).

## Implementation

**Web:** CSS transitions and animations on the tokens; Web Animations (`element.animate`) where a
motion starts from wherever the last one was or is measured when it starts (the member sheet's
rise, the map's drop and pop, Funkeln), reading the tokens with `durationToken` / `easingToken`;
the View Transitions API for the push. The shared pieces live in the UI base (`@fabkho/ui`, its README; `UI_LAYER=/path/to/fabkho-ui` works on a local
checkout of it: `UiSheet`, `UiConfirm`, `UiReveal`, `UiListMotion`, `UiSkeleton`, `UiTabBar`, `useArrival`,
`useSwipeDown`, `useKeyboardViewport`, `useHideOnScroll`, `utils/motion.ts`).

**iOS (parked):** SwiftUI animations with the curves in `ios/Trappist/UI/Theme/Motion.swift`,
built from the same tokens; Reduce Motion via `@Environment(\.accessibilityReduceMotion)`.

**Android (port):** Compose `animate*AsState` / `AnimatedVisibility` with the same tokens.
