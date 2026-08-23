---
name: Trappist Design Narrative
source: Google Stitch export, 2026-08-23
colors:
  surface: '#fff8f4'
  surface-dim: '#dfd9d5'
  surface-bright: '#fff8f4'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f9f2ef'
  surface-container: '#f3ede9'
  surface-container-high: '#ede7e3'
  surface-container-highest: '#e7e1de'
  on-surface: '#1d1b19'
  on-surface-variant: '#504441'
  inverse-surface: '#32302e'
  inverse-on-surface: '#f6efec'
  outline: '#827470'
  outline-variant: '#d4c3be'
  surface-tint: '#77574d'
  primary: '#2c160f'
  on-primary: '#ffffff'
  primary-container: '#442a22'
  on-primary-container: '#b59085'
  inverse-primary: '#e7bdb1'
  secondary: '#735850'
  on-secondary: '#ffffff'
  secondary-container: '#ffdbd0'
  on-secondary-container: '#795e56'
  tertiary: '#06201e'
  on-tertiary: '#ffffff'
  tertiary-container: '#1c3533'
  on-tertiary-container: '#849e9b'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#ffdbd0'
  primary-fixed-dim: '#e7bdb1'
  on-primary-fixed: '#2c160f'
  on-primary-fixed-variant: '#5d4037'
  secondary-fixed: '#ffdbd0'
  secondary-fixed-dim: '#e1bfb5'
  on-secondary-fixed: '#2a1711'
  on-secondary-fixed-variant: '#594139'
  tertiary-fixed: '#cde8e5'
  tertiary-fixed-dim: '#b1ccc9'
  on-tertiary-fixed: '#051f1e'
  on-tertiary-fixed-variant: '#334b49'
  background: '#fff8f4'
  on-background: '#1d1b19'
  surface-variant: '#e7e1de'
typography:
  display-lg: { fontFamily: Newsreader, fontSize: 32px, fontWeight: '600', lineHeight: 40px, letterSpacing: -0.01em }
  headline-md: { fontFamily: Newsreader, fontSize: 24px, fontWeight: '500', lineHeight: 32px }
  title-sm: { fontFamily: Newsreader, fontSize: 20px, fontWeight: '500', lineHeight: 28px }
  body-lg: { fontFamily: Manrope, fontSize: 17px, fontWeight: '400', lineHeight: 24px }
  label-md: { fontFamily: Manrope, fontSize: 15px, fontWeight: '500', lineHeight: 20px }
  caption: { fontFamily: Manrope, fontSize: 13px, fontWeight: '400', lineHeight: 18px }
  overline: { fontFamily: Manrope, fontSize: 12px, fontWeight: '600', lineHeight: 16px, letterSpacing: 0.1em }
  stats: { fontFamily: Manrope, fontSize: 17px, fontWeight: '400' }
rounded: { sm: 0.25rem, DEFAULT: 0.5rem, md: 0.75rem, lg: 1rem, xl: 1.5rem, full: 9999px }
spacing: { margin-screen: 20px, unit: 8px, gutter: 16px, padding-card: 16px, padding-input-h: 16px, padding-input-v: 12px }
---

## Brand & Style

The design system is rooted in the "Tactile Minimalism" movement, specifically tailored to evoke the quiet, centered atmosphere of a private book retreat. The aesthetic is "Paper-and-Ink"—prioritizing physical texture metaphors, matte finishes, and a cozy, hand-picked warmth.

The target audience consists of women seeking a sanctuary for intellectual and emotional connection. The UI response is calm, grounded, and whimsical, avoiding the frantic energy of typical social apps. By utilizing a "sticker-set" philosophy, elements appear as if they could be touched, peeled, and moved on a heavy-weight cream paper stock. There are no glows, no digital gradients, and no aggressive glass effects; instead, the system relies on subtle tonal shifts and precise hairlines to define structure.

## Colors

The palette is anchored in organic, earth-toned neutrals that mimic natural materials.
- **Base Layer:** The `#F9F7F4` background acts as a "canvas" or heavy paper sheet.
- **Surface Layer:** Cards and inputs use a crisp `#FFFFFF` to "pop" forward slightly without harshness.
- **Accentuation:** The Primary Brown (`#442A22`) provides authoritative warmth for high-priority actions, while the Soft Peach (`#FFDBD0`) serves as a secondary highlight for tags or supportive UI.
- **Hairlines:** All borders should be rendered at 0.5px (or 1px on lower density screens) using `#D4C3BE` to maintain a delicate, sketched appearance.

## Typography

This design system uses a sophisticated pairing of an authoritative serif and a modern, clean sans-serif.
- **Newsreader:** Reserved for titles, headings, and names. It provides the "literary" feel essential to a book retreat community. Use a 600 weight for major screens and 500 for secondary headers.
- **Manrope:** Used for all functional text, including body copy and labels. Its high legibility ensures the app remains accessible.
- **Tabular Figures:** For any numerical data (dates, page numbers, timestamps), enable tabular figures in Manrope to ensure vertical alignment and a clean, "cataloged" look.

## Layout & Spacing

The layout is governed by a strict 8pt grid system to maintain rhythm, with a custom 20px margin on screen edges to provide a spacious, uncrowded feel.
- **Grid:** Use a fluid column system (4 columns for mobile) with 16px gutters.
- **Breathing Room:** Content should never feel cramped. Vertical rhythm follows 8px increments (8, 16, 24, 32, 48).
- **Responsive:** On tablet devices, the screen margin increases to 40px, and content is centered in a maximum 600px container to maintain the intimacy of the reading experience.

## Elevation & Depth

Depth in this design system is achieved through "Paper Stacking" rather than traditional lighting.
- **Base Elevation:** The background is the lowest layer.
- **Mid Elevation (Cards):** Cards sit just above the background with a very soft, diffused shadow (`0 4 20 rgba(28,26,24,0.06)`). This represents a sheet of paper resting on a table.
- **High Elevation (Floating):** Navigation bars or floating action buttons use a slightly stronger shadow (`0 6 24 rgba(28,26,24,0.10)`) to denote they are physically closer to the user.
- **Interactions:** When an element is "pressed," it should not move in Z-space. Instead, swap the background color to `#ECE8E3` (Pressed) to indicate physical contact.

## Shapes

The shape language is soft and approachable, utilizing "squircle" (continuous) corners to avoid the mechanical look of standard geometric radii.
- **Pill Shapes:** Reserved for "active" or "changeable" items like Buttons and Chips. This reinforces their identity as tactile stickers.
- **Containers:** Input fields use a 12px base radius, while Cards use 16px.
- **Bottom Sheets:** Use a 24px top radius (or 28px for large sheets) to create a soft "pocket" effect.

## Components

- **Buttons:** Primary buttons are 50px tall, fully rounded (pill), using the Brown accent with white text. They should feel substantial.
- **Inputs:** White background, 12px radius, with a 0.5px hairline border. The placeholder text uses the soft brown `#827470`.
- **Avatars:** Circular (40px on maps). Always include a 2px white ring to separate the avatar from the background or map imagery. Use the curated avatar palette for default fills.
- **Tab Bar:** The only exception to the "matte" rule. Use a floating pill-shaped bar with a blurred translucent white background to allow content to peek through during scroll.
- **Chat Bubbles:** 22px radius. Bubbles should appear like "notes" shared between members.
- **Chips:** Resting chips use the `#F3F0EC` grouped background color; active chips use the Soft Peach accent.

---

## Reconciliation with `DESIGN.md` / `app/src/theme`

Stitch's Material-style export and our guideline agree on intent; the deltas and what the code uses:

| Topic | Stitch | Guideline / code | Decision |
|---|---|---|---|
| Background | `#FFF8F4` (pinker) in tokens, `#F9F7F4` in prose | `#F9F7F4` | Keep `#F9F7F4` (prose + website brand); Stitch token is a Material-generated artifact |
| Surface hierarchy | low `#F9F2EF`, container `#F3EDE9`, high `#EDE7E3` | `#F3F0EC` / `#ECE8E3` / `#E5E0DA` | Keep ours (slightly less pink, closer to the website) |
| Ink | `#1D1B19` | `#1C1A18` | Equivalent; keep ours |
| Primary | `#2C160F` with container `#442A22` | accent `#442A22` | Keep `#442A22` as the accent; `#2C160F` = `onAccentSoft` / pressed-on-accent |
| Tertiary/success | `#06201E` dark teal, fixed `#CDE8E5` | `#4A6361` | Keep `#4A6361` for ticks/connected; adopt `#CDE8E5` as `successSoft` |
| Display type | 32/40 weight 600 | 34/38 weight 500 | Adopt Stitch: 32/40/600 — better at large Dynamic Type |
| Headline/title | 24/32 500, 20/28 500 | 26/30 500, 20/24 600 | Adopt Stitch line heights (more air): title 24/32, heading 20/28 |
| Caption weight | 400 | 500 | Adopt 400 (calmer) |
| Overline tracking | 0.1em (=1.2px) | 0.8px | Adopt 1.2px |
| Chat bubble radius | 22 | 16 (lg) | Adopt 22 as `radius.bubble` |
| Large sheet radius | 28 | 24 | Adopt 28 as `radius.sheetLarge` |
| Input padding | 16h / 12v | 12×16 | Same thing, formalised as `space.inputH/V` |
| Tablet | 40 margin, 600 max | not specified | Adopt as `space.screenTablet` / `size.maxContent` |
| Press feedback | color swap to `#ECE8E3`, no Z motion | scale 0.97 + overlay | Both: color swap for rows/cards, scale only on buttons/avatars (MOTION.md) |
