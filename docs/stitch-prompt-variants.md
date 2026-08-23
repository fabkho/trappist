# Stitch prompt variants — three playfulness levels

Each variant **replaces the "Vibe", "Visual system → Shape & depth", "Components → Avatar / Empty states"
and "Motion" notes** of `stitch-prompt.md`. Everything else (colors, typography, chrome, screen list,
German copy, what to avoid) stays exactly the same — paste the base prompt and swap in the block.

---

## Variant A — "Papier" (quiet, editorial)

**Vibe.** A well-set book page. Warm paper, ink, and faces. Everything is aligned to a strict 8pt grid; whitespace does the work. Feels like a private, beautifully typeset address book. Playfulness comes only from the people in it.

**Expressive rules**
- Radii at the small end: cards 12, inputs 10, buttons pill. Corners are quiet.
- Serif used sparingly: screen titles and names only, weight 500.
- Avatars are plain circles; initials fallback in one neutral fill (`#CFC5B8`) for everyone — no palette variation.
- Map: almost monochrome; water one shade darker than land; markers are the only color.
- Empty states: a single thin SF Symbol (48px, placeholder gray), a serif sentence, nothing else.
- Welcome hero: the wordmark alone, large, with a thin hairline rule beneath — no avatar cluster.
- Overlines in uppercase tracked Manrope as section structure everywhere, like a book's running heads.
- Motion: crossfades only. Nothing scales, nothing bounces.

---

## Variant B — "Konstellation" (warm, softly characterful) — recommended default

**Vibe.** Warm, calm, paper-like — with a wink. The community is a small constellation: avatars cluster and overlap like stars; faces are the hero and the interface smiles a little without ever getting loud.

**Expressive rules**
- Radii as in the guideline: cards 16, inputs 12, sheets 24, buttons pill; continuous corners.
- Serif for titles, headings and names, weight 500–600; allow one italic serif line per screen for warmth (e.g. the tagline, the "Willkommen, Lena" step, empty-state headlines).
- Initials avatars use the six-color fallback palette, picked per person; on the map a cluster is drawn as 2–3 slightly overlapping avatars with a count pill, not a plain circle.
- Welcome hero: a loose cluster of 5–7 overlapping avatars in the palette, arranged like a constellation with faint hairline "orbit" arcs in `#D4C3BE`.
- The onboarding progress indicator is a row of 7 small dots; the current one is a slightly larger accent dot.
- "Ihr seid jetzt verbunden" card in chat: the two avatars overlap with a faint hairline ring around both.
- Empty states: symbol + italic serif headline + one sentence; the map empty state shows the own avatar with a soft `#FFDBD0` halo.
- Chips get a 1pt accent-soft ring when selected, in addition to the fill.
- Motion: ease-out; a tapped avatar scales 1.08 with a light haptic; sheet opens with a gentle settle.

---

## Variant C — "Lesekreis" (playful, tactile, still matte)

**Vibe.** A cozy reading circle. Hand-picked warmth: rounded, tactile, a little whimsical — like a paper sticker set, but every element still obeys the palette, the matte rule, and the one-accent rule. Playful through shape, scale and composition, never through color noise or effects.

**Expressive rules**
- Radii at the large end: cards 20, inputs 14, sheets 28, buttons pill; generously continuous corners.
- Serif goes bigger: display titles at 40px on the welcome and "Fertig" screens; names on profile sheets at 30px. Italic serif permitted in captions like "28 · Leipzig".
- Avatars get personality: the initials fallback uses the six-color palette **plus** a tiny book-spine glyph or a single letter set in Newsreader italic; photo avatars may have a 3pt `#FFDBD0` ring on the map.
- Map markers vary in size by recency of activity (36–48px) so the map feels alive; clusters render as a little stack of 3 avatars fanned out at ±8° with a count pill.
- Welcome hero: avatars arranged as a wobbly ring around the wordmark, plus one or two faint hairline doodles (a small open-book outline, a dotted orbit) in `#D4C3BE`.
- Onboarding: each step title starts with a short serif italic "lead-in" ("Zuerst —", "Und jetzt —", "Fast fertig —") above the question; progress is a row of 7 small paper-colored circles that fill in accent.
- Genre chips carry a monochrome symbol before the label; Top-3 inputs are rendered as three stacked "book spines" (tall rounded rows with a number badge on the left).
- Chat: bubbles get a slightly larger 22px radius and the own bubble's tail corner is 6px; the phone-share card has a dashed hairline border like a torn-off note.
- Empty states: a small monochrome line illustration built from the same doodle vocabulary (book, orbit, cup), italic serif headline, one sentence.
- Tab bar icons switch to filled variants when active, with a subtle 1.1 scale.
- Motion: spring-y ease-out-back on chip selection and avatar tap, a brief 1.04 "breathe" on the map empty-state avatar; everything else stays ease-out. Still no glass, gradients or glow.
