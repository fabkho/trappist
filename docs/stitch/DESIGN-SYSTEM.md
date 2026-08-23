---
name: Trappist Design Narrative
source: Google Stitch MCP export
project: Trappist Book Circle (projects/3503603614747880569)
projectType: TEXT_TO_UI_PRO
deviceType: MOBILE
exported: 2026-08-23
updated_in_stitch: 2026-08-23T12:06:13.986497Z
asset: assets/6e820b8a19124e248d1071883a7cee2b
---

# Trappist Design Narrative

Verbatim export of the design system held in Stitch. Do not hand-edit — re-run the pull to refresh.
`docs/DESIGN.md` remains the authored guideline; where the two disagree, see the reconciliation note
at the end of this file.

## Style guidelines (as stored in Stitch)

## Brand & Style

The design system is rooted in the "Tactile Minimalism" movement, specifically tailored to evoke the quiet, centered atmosphere of a private book retreat. The aesthetic is "Paper-and-Ink"—prioritizing physical texture metaphors, matte finishes, and a cozy, hand-picked warmth.

The target audience consists of women seeking a sanctuary for intellectual and emotional connection. The UI response is calm, grounded, and whimsical, avoiding the frantic energy of typical social apps. By utilizing a "sticker-set" philosophy, elements appear as if they could be touched, peeled, and moved on a heavy-weight cream paper stock. There are no glows, no digital gradients, and no aggressive glass effects; instead, the system relies on subtle tonal shifts and precise hairlines to define structure.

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

## Components

- **Buttons:** Primary buttons are 50px tall, fully rounded (pill), using the Brown accent with white text. They should feel substantial.
- **Inputs:** White background, 12px radius, with a 0.5px hairline border. The placeholder text uses the soft brown `#827470`.
- **Avatars:** Circular (40px on maps). Always include a 2px white ring to separate the avatar from the background or map imagery. Use the curated avatar palette for default fills.
- **Tab Bar:** The only exception to the "matte" rule. Use a floating pill-shaped bar with a blurred translucent white background to allow content to peek through during scroll.
- **Chat Bubbles:** 22px radius. Bubbles should appear like "notes" shared between members.
- **Chips:** Resting chips use the `#F3F0EC` grouped background color; active chips use the Soft Peach accent.

## Theme

```json
{
  "colorMode": "LIGHT",
  "font": "NEWSREADER",
  "roundness": "ROUND_EIGHT",
  "customColor": "#442a22",
  "headlineFont": "NEWSREADER",
  "bodyFont": "MANROPE",
  "labelFont": "MANROPE",
  "namedColors": {
    "background": "#fff8f4",
    "error": "#ba1a1a",
    "error_container": "#ffdad6",
    "inverse_on_surface": "#f6efec",
    "inverse_primary": "#e7bdb1",
    "inverse_surface": "#32302e",
    "on_background": "#1d1b19",
    "on_error": "#ffffff",
    "on_error_container": "#93000a",
    "on_primary": "#ffffff",
    "on_primary_container": "#b59085",
    "on_primary_fixed": "#2c160f",
    "on_primary_fixed_variant": "#5d4037",
    "on_secondary": "#ffffff",
    "on_secondary_container": "#795e56",
    "on_secondary_fixed": "#2a1711",
    "on_secondary_fixed_variant": "#594139",
    "on_surface": "#1d1b19",
    "on_surface_variant": "#504441",
    "on_tertiary": "#ffffff",
    "on_tertiary_container": "#849e9b",
    "on_tertiary_fixed": "#051f1e",
    "on_tertiary_fixed_variant": "#334b49",
    "outline": "#827470",
    "outline_variant": "#d4c3be",
    "primary": "#2c160f",
    "primary_container": "#442a22",
    "primary_fixed": "#ffdbd0",
    "primary_fixed_dim": "#e7bdb1",
    "secondary": "#735850",
    "secondary_container": "#ffdbd0",
    "secondary_fixed": "#ffdbd0",
    "secondary_fixed_dim": "#e1bfb5",
    "surface": "#fff8f4",
    "surface_bright": "#fff8f4",
    "surface_container": "#f3ede9",
    "surface_container_high": "#ede7e3",
    "surface_container_highest": "#e7e1de",
    "surface_container_low": "#f9f2ef",
    "surface_container_lowest": "#ffffff",
    "surface_dim": "#dfd9d5",
    "surface_tint": "#77574d",
    "surface_variant": "#e7e1de",
    "tertiary": "#06201e",
    "tertiary_container": "#1c3533",
    "tertiary_fixed": "#cde8e5",
    "tertiary_fixed_dim": "#b1ccc9"
  },
  "designMd": "---\nname: Trappist Design Narrative\ncolors:\n  surface: '#fff8f4'\n  surface-dim: '#dfd9d5'\n  surface-bright: '#fff8f4'\n  surface-container-lowest: '#ffffff'\n  surface-container-low: '#f9f2ef'\n  surface-container: '#f3ede9'\n  surface-container-high: '#ede7e3'\n  surface-container-highest: '#e7e1de'\n  on-surface: '#1d1b19'\n  on-surface-variant: '#504441'\n  inverse-surface: '#32302e'\n  inverse-on-surface: '#f6efec'\n  outline: '#827470'\n  outline-variant: '#d4c3be'\n  surface-tint: '#77574d'\n  primary: '#2c160f'\n  on-primary: '#ffffff'\n  primary-container: '#442a22'\n  on-primary-container: '#b59085'\n  inverse-primary: '#e7bdb1'\n  secondary: '#735850'\n  on-secondary: '#ffffff'\n  secondary-container: '#ffdbd0'\n  on-secondary-container: '#795e56'\n  tertiary: '#06201e'\n  on-tertiary: '#ffffff'\n  tertiary-container: '#1c3533'\n  on-tertiary-container: '#849e9b'\n  error: '#ba1a1a'\n  on-error: '#ffffff'\n  error-container: '#ffdad6'\n  on-error-container: '#93000a'\n  primary-fixed: '#ffdbd0'\n  primary-fixed-dim: '#e7bdb1'\n  on-primary-fixed: '#2c160f'\n  on-primary-fixed-variant: '#5d4037'\n  secondary-fixed: '#ffdbd0'\n  secondary-fixed-dim: '#e1bfb5'\n  on-secondary-fixed: '#2a1711'\n  on-secondary-fixed-variant: '#594139'\n  tertiary-fixed: '#cde8e5'\n  tertiary-fixed-dim: '#b1ccc9'\n  on-tertiary-fixed: '#051f1e'\n  on-tertiary-fixed-variant: '#334b49'\n  background: '#fff8f4'\n  on-background: '#1d1b19'\n  surface-variant: '#e7e1de'\ntypography:\n  display-lg:\n    fontFamily: Newsreader\n    fontSize: 32px\n    fontWeight: '600'\n    lineHeight: 40px\n    letterSpacing: -0.01em\n  headline-md:\n    fontFamily: Newsreader\n    fontSize: 24px\n    fontWeight: '500'\n    lineHeight: 32px\n  title-sm:\n    fontFamily: Newsreader\n    fontSize: 20px\n    fontWeight: '500'\n    lineHeight: 28px\n  body-lg:\n    fontFamily: Manrope\n    fontSize: 17px\n    fontWeight: '400'\n    lineHeight: 24px\n  label-md:\n    fontFamily: Manrope\n    fontSize: 15px\n    fontWeight: '500'\n    lineHeight: 20px\n  caption:\n    fontFamily: Manrope\n    fontSize: 13px\n    fontWeight: '400'\n    lineHeight: 18px\n  overline:\n    fontFamily: Manrope\n    fontSize: 12px\n    fontWeight: '600'\n    lineHeight: 16px\n    letterSpacing: 0.1em\n  stats:\n    fontFamily: Manrope\n    fontSize: 17px\n    fontWeight: '400'\nrounded:\n  sm: 0.25rem\n  DEFAULT: 0.5rem\n  md: 0.75rem\n  lg: 1rem\n  xl: 1.5rem\n  full: 9999px\nspacing:\n  margin-screen: 20px\n  unit: 8px\n  gutter: 16px\n  padding-card: 16px\n  padding-input-h: 16px\n  padding-input-v: 12px\n---\n\n## Brand & Style\n\nThe design system is rooted in the \"Tactile Minimalism\" movement, specifically tailored to evoke the quiet, centered atmosphere of a private book retreat. The aesthetic is \"Paper-and-Ink\"\u2014prioritizing physical texture metaphors, matte finishes, and a cozy, hand-picked warmth.\n\nThe target audience consists of women seeking a sanctuary for intellectual and emotional connection. The UI response is calm, grounded, and whimsical, avoiding the frantic energy of typical social apps. By utilizing a \"sticker-set\" philosophy, elements appear as if they could be touched, peeled, and moved on a heavy-weight cream paper stock. There are no glows, no digital gradients, and no aggressive glass effects; instead, the system relies on subtle tonal shifts and precise hairlines to define structure.\n\n## Colors\n\nThe palette is anchored in organic, earth-toned neutrals that mimic natural materials. \n- **Base Layer:** The `#F9F7F4` background acts as a \"canvas\" or heavy paper sheet.\n- **Surface Layer:** Cards and inputs use a crisp `#FFFFFF` to \"pop\" forward slightly without harshness.\n- **Accentuation:** The Primary Brown (`#442A22`) provides authoritative warmth for high-priority actions, while the Soft Peach (`#FFDBD0`) serves as a secondary highlight for tags or supportive UI.\n- **Hairlines:** All borders should be rendered at 0.5px (or 1px on lower density screens) using `#D4C3BE` to maintain a delicate, sketched appearance.\n\n## Typography\n\nThis design system uses a sophisticated pairing of an authoritative serif and a modern, clean sans-serif.\n- **Newsreader:** Reserved for titles, headings, and names. It provides the \"literary\" feel essential to a book retreat community. Use a 600 weight for major screens and 500 for secondary headers.\n- **Manrope:** Used for all functional text, including body copy and labels. Its high legibility ensures the app remains accessible. \n- **Tabular Figures:** For any numerical data (dates, page numbers, timestamps), enable tabular figures in Manrope to ensure vertical alignment and a clean, \"cataloged\" look.\n\n## Layout & Spacing\n\nThe layout is governed by a strict 8pt grid system to maintain rhythm, with a custom 20px margin on screen edges to provide a spacious, uncrowded feel.\n- **Grid:** Use a fluid column system (4 columns for mobile) with 16px gutters.\n- **Breathing Room:** Content should never feel cramped. Vertical rhythm follows 8px increments (8, 16, 24, 32, 48).\n- **Responsive:** On tablet devices, the screen margin increases to 40px, and content is centered in a maximum 600px container to maintain the intimacy of the reading experience.\n\n## Elevation & Depth\n\nDepth in this design system is achieved through \"Paper Stacking\" rather than traditional lighting.\n- **Base Elevation:** The background is the lowest layer.\n- **Mid Elevation (Cards):** Cards sit just above the background with a very soft, diffused shadow (`0 4 20 rgba(28,26,24,0.06)`). This represents a sheet of paper resting on a table.\n- **High Elevation (Floating):** Navigation bars or floating action buttons use a slightly stronger shadow (`0 6 24 rgba(28,26,24,0.10)`) to denote they are physically closer to the user.\n- **Interactions:** When an element is \"pressed,\" it should not move in Z-space. Instead, swap the background color to `#ECE8E3` (Pressed) to indicate physical contact.\n\n## Shapes\n\nThe shape language is soft and approachable, utilizing \"squircle\" (continuous) corners to avoid the mechanical look of standard geometric radii.\n- **Pill Shapes:** Reserved for \"active\" or \"changeable\" items like Buttons and Chips. This reinforces their identity as tactile stickers.\n- **Containers:** Input fields use a 12px base radius, while Cards use 16px.\n- **Bottom Sheets:** Use a 24px top radius (or 28px for large sheets) to create a soft \"pocket\" effect.\n\n## Components\n\n- **Buttons:** Primary buttons are 50px tall, fully rounded (pill), using the Brown accent with white text. They should feel substantial.\n- **Inputs:** White background, 12px radius, with a 0.5px hairline border. The placeholder text uses the soft brown `#827470`.\n- **Avatars:** Circular (40px on maps). Always include a 2px white ring to separate the avatar from the background or map imagery. Use the curated avatar palette for default fills.\n- **Tab Bar:** The only exception to the \"matte\" rule. Use a floating pill-shaped bar with a blurred translucent white background to allow content to peek through during scroll.\n- **Chat Bubbles:** 22px radius. Bubbles should appear like \"notes\" shared between members.\n- **Chips:** Resting chips use the `#F3F0EC` grouped background color; active chips use the Soft Peach accent.",
  "colorVariant": "FIDELITY",
  "overridePrimaryColor": "#442a22",
  "overrideSecondaryColor": "#ffdbd0",
  "overrideTertiaryColor": "#4a6361",
  "overrideNeutralColor": "#1c1a18",
  "spacingScale": 2,
  "typography": {
    "body-lg": {
      "fontFamily": "Manrope",
      "fontSize": "17px",
      "fontWeight": "400",
      "lineHeight": "24px"
    },
    "caption": {
      "fontFamily": "Manrope",
      "fontSize": "13px",
      "fontWeight": "400",
      "lineHeight": "18px"
    },
    "display-lg": {
      "fontFamily": "Newsreader",
      "fontSize": "32px",
      "fontWeight": "600",
      "lineHeight": "40px",
      "letterSpacing": "-0.01em"
    },
    "headline-md": {
      "fontFamily": "Newsreader",
      "fontSize": "24px",
      "fontWeight": "500",
      "lineHeight": "32px"
    },
    "label-md": {
      "fontFamily": "Manrope",
      "fontSize": "15px",
      "fontWeight": "500",
      "lineHeight": "20px"
    },
    "overline": {
      "fontFamily": "Manrope",
      "fontSize": "12px",
      "fontWeight": "600",
      "lineHeight": "16px",
      "letterSpacing": "0.1em"
    },
    "stats": {
      "fontFamily": "Manrope",
      "fontSize": "17px",
      "fontWeight": "400"
    },
    "title-sm": {
      "fontFamily": "Newsreader",
      "fontSize": "20px",
      "fontWeight": "500",
      "lineHeight": "28px"
    }
  },
  "spacing": {
    "gutter": "16px",
    "margin-screen": "20px",
    "padding-card": "16px",
    "padding-input-h": "16px",
    "padding-input-v": "12px",
    "unit": "8px"
  },
  "headlineFontFamily": "Newsreader",
  "bodyFontFamily": "Manrope",
  "labelFontFamily": "Manrope"
}
```

## Project design theme

```json
{
  "colorMode": "LIGHT",
  "font": "NEWSREADER",
  "roundness": "ROUND_EIGHT",
  "customColor": "#442a22",
  "headlineFont": "NEWSREADER",
  "bodyFont": "MANROPE",
  "labelFont": "MANROPE",
  "namedColors": {
    "background": "#fff8f4",
    "error": "#ba1a1a",
    "error_container": "#ffdad6",
    "inverse_on_surface": "#f6efec",
    "inverse_primary": "#e7bdb1",
    "inverse_surface": "#32302e",
    "on_background": "#1d1b19",
    "on_error": "#ffffff",
    "on_error_container": "#93000a",
    "on_primary": "#ffffff",
    "on_primary_container": "#b59085",
    "on_primary_fixed": "#2c160f",
    "on_primary_fixed_variant": "#5d4037",
    "on_secondary": "#ffffff",
    "on_secondary_container": "#795e56",
    "on_secondary_fixed": "#2a1711",
    "on_secondary_fixed_variant": "#594139",
    "on_surface": "#1d1b19",
    "on_surface_variant": "#504441",
    "on_tertiary": "#ffffff",
    "on_tertiary_container": "#849e9b",
    "on_tertiary_fixed": "#051f1e",
    "on_tertiary_fixed_variant": "#334b49",
    "outline": "#827470",
    "outline_variant": "#d4c3be",
    "primary": "#2c160f",
    "primary_container": "#442a22",
    "primary_fixed": "#ffdbd0",
    "primary_fixed_dim": "#e7bdb1",
    "secondary": "#735850",
    "secondary_container": "#ffdbd0",
    "secondary_fixed": "#ffdbd0",
    "secondary_fixed_dim": "#e1bfb5",
    "surface": "#fff8f4",
    "surface_bright": "#fff8f4",
    "surface_container": "#f3ede9",
    "surface_container_high": "#ede7e3",
    "surface_container_highest": "#e7e1de",
    "surface_container_low": "#f9f2ef",
    "surface_container_lowest": "#ffffff",
    "surface_dim": "#dfd9d5",
    "surface_tint": "#77574d",
    "surface_variant": "#e7e1de",
    "tertiary": "#06201e",
    "tertiary_container": "#1c3533",
    "tertiary_fixed": "#cde8e5",
    "tertiary_fixed_dim": "#b1ccc9"
  },
  "designMd": "---\nname: Trappist Design Narrative\ncolors:\n  surface: '#fff8f4'\n  surface-dim: '#dfd9d5'\n  surface-bright: '#fff8f4'\n  surface-container-lowest: '#ffffff'\n  surface-container-low: '#f9f2ef'\n  surface-container: '#f3ede9'\n  surface-container-high: '#ede7e3'\n  surface-container-highest: '#e7e1de'\n  on-surface: '#1d1b19'\n  on-surface-variant: '#504441'\n  inverse-surface: '#32302e'\n  inverse-on-surface: '#f6efec'\n  outline: '#827470'\n  outline-variant: '#d4c3be'\n  surface-tint: '#77574d'\n  primary: '#2c160f'\n  on-primary: '#ffffff'\n  primary-container: '#442a22'\n  on-primary-container: '#b59085'\n  inverse-primary: '#e7bdb1'\n  secondary: '#735850'\n  on-secondary: '#ffffff'\n  secondary-container: '#ffdbd0'\n  on-secondary-container: '#795e56'\n  tertiary: '#06201e'\n  on-tertiary: '#ffffff'\n  tertiary-container: '#1c3533'\n  on-tertiary-container: '#849e9b'\n  error: '#ba1a1a'\n  on-error: '#ffffff'\n  error-container: '#ffdad6'\n  on-error-container: '#93000a'\n  primary-fixed: '#ffdbd0'\n  primary-fixed-dim: '#e7bdb1'\n  on-primary-fixed: '#2c160f'\n  on-primary-fixed-variant: '#5d4037'\n  secondary-fixed: '#ffdbd0'\n  secondary-fixed-dim: '#e1bfb5'\n  on-secondary-fixed: '#2a1711'\n  on-secondary-fixed-variant: '#594139'\n  tertiary-fixed: '#cde8e5'\n  tertiary-fixed-dim: '#b1ccc9'\n  on-tertiary-fixed: '#051f1e'\n  on-tertiary-fixed-variant: '#334b49'\n  background: '#fff8f4'\n  on-background: '#1d1b19'\n  surface-variant: '#e7e1de'\ntypography:\n  display-lg:\n    fontFamily: Newsreader\n    fontSize: 32px\n    fontWeight: '600'\n    lineHeight: 40px\n    letterSpacing: -0.01em\n  headline-md:\n    fontFamily: Newsreader\n    fontSize: 24px\n    fontWeight: '500'\n    lineHeight: 32px\n  title-sm:\n    fontFamily: Newsreader\n    fontSize: 20px\n    fontWeight: '500'\n    lineHeight: 28px\n  body-lg:\n    fontFamily: Manrope\n    fontSize: 17px\n    fontWeight: '400'\n    lineHeight: 24px\n  label-md:\n    fontFamily: Manrope\n    fontSize: 15px\n    fontWeight: '500'\n    lineHeight: 20px\n  caption:\n    fontFamily: Manrope\n    fontSize: 13px\n    fontWeight: '400'\n    lineHeight: 18px\n  overline:\n    fontFamily: Manrope\n    fontSize: 12px\n    fontWeight: '600'\n    lineHeight: 16px\n    letterSpacing: 0.1em\n  stats:\n    fontFamily: Manrope\n    fontSize: 17px\n    fontWeight: '400'\nrounded:\n  sm: 0.25rem\n  DEFAULT: 0.5rem\n  md: 0.75rem\n  lg: 1rem\n  xl: 1.5rem\n  full: 9999px\nspacing:\n  margin-screen: 20px\n  unit: 8px\n  gutter: 16px\n  padding-card: 16px\n  padding-input-h: 16px\n  padding-input-v: 12px\n---\n\n## Brand & Style\n\nThe design system is rooted in the \"Tactile Minimalism\" movement, specifically tailored to evoke the quiet, centered atmosphere of a private book retreat. The aesthetic is \"Paper-and-Ink\"\u2014prioritizing physical texture metaphors, matte finishes, and a cozy, hand-picked warmth.\n\nThe target audience consists of women seeking a sanctuary for intellectual and emotional connection. The UI response is calm, grounded, and whimsical, avoiding the frantic energy of typical social apps. By utilizing a \"sticker-set\" philosophy, elements appear as if they could be touched, peeled, and moved on a heavy-weight cream paper stock. There are no glows, no digital gradients, and no aggressive glass effects; instead, the system relies on subtle tonal shifts and precise hairlines to define structure.\n\n## Colors\n\nThe palette is anchored in organic, earth-toned neutrals that mimic natural materials. \n- **Base Layer:** The `#F9F7F4` background acts as a \"canvas\" or heavy paper sheet.\n- **Surface Layer:** Cards and inputs use a crisp `#FFFFFF` to \"pop\" forward slightly without harshness.\n- **Accentuation:** The Primary Brown (`#442A22`) provides authoritative warmth for high-priority actions, while the Soft Peach (`#FFDBD0`) serves as a secondary highlight for tags or supportive UI.\n- **Hairlines:** All borders should be rendered at 0.5px (or 1px on lower density screens) using `#D4C3BE` to maintain a delicate, sketched appearance.\n\n## Typography\n\nThis design system uses a sophisticated pairing of an authoritative serif and a modern, clean sans-serif.\n- **Newsreader:** Reserved for titles, headings, and names. It provides the \"literary\" feel essential to a book retreat community. Use a 600 weight for major screens and 500 for secondary headers.\n- **Manrope:** Used for all functional text, including body copy and labels. Its high legibility ensures the app remains accessible. \n- **Tabular Figures:** For any numerical data (dates, page numbers, timestamps), enable tabular figures in Manrope to ensure vertical alignment and a clean, \"cataloged\" look.\n\n## Layout & Spacing\n\nThe layout is governed by a strict 8pt grid system to maintain rhythm, with a custom 20px margin on screen edges to provide a spacious, uncrowded feel.\n- **Grid:** Use a fluid column system (4 columns for mobile) with 16px gutters.\n- **Breathing Room:** Content should never feel cramped. Vertical rhythm follows 8px increments (8, 16, 24, 32, 48).\n- **Responsive:** On tablet devices, the screen margin increases to 40px, and content is centered in a maximum 600px container to maintain the intimacy of the reading experience.\n\n## Elevation & Depth\n\nDepth in this design system is achieved through \"Paper Stacking\" rather than traditional lighting.\n- **Base Elevation:** The background is the lowest layer.\n- **Mid Elevation (Cards):** Cards sit just above the background with a very soft, diffused shadow (`0 4 20 rgba(28,26,24,0.06)`). This represents a sheet of paper resting on a table.\n- **High Elevation (Floating):** Navigation bars or floating action buttons use a slightly stronger shadow (`0 6 24 rgba(28,26,24,0.10)`) to denote they are physically closer to the user.\n- **Interactions:** When an element is \"pressed,\" it should not move in Z-space. Instead, swap the background color to `#ECE8E3` (Pressed) to indicate physical contact.\n\n## Shapes\n\nThe shape language is soft and approachable, utilizing \"squircle\" (continuous) corners to avoid the mechanical look of standard geometric radii.\n- **Pill Shapes:** Reserved for \"active\" or \"changeable\" items like Buttons and Chips. This reinforces their identity as tactile stickers.\n- **Containers:** Input fields use a 12px base radius, while Cards use 16px.\n- **Bottom Sheets:** Use a 24px top radius (or 28px for large sheets) to create a soft \"pocket\" effect.\n\n## Components\n\n- **Buttons:** Primary buttons are 50px tall, fully rounded (pill), using the Brown accent with white text. They should feel substantial.\n- **Inputs:** White background, 12px radius, with a 0.5px hairline border. The placeholder text uses the soft brown `#827470`.\n- **Avatars:** Circular (40px on maps). Always include a 2px white ring to separate the avatar from the background or map imagery. Use the curated avatar palette for default fills.\n- **Tab Bar:** The only exception to the \"matte\" rule. Use a floating pill-shaped bar with a blurred translucent white background to allow content to peek through during scroll.\n- **Chat Bubbles:** 22px radius. Bubbles should appear like \"notes\" shared between members.\n- **Chips:** Resting chips use the `#F3F0EC` grouped background color; active chips use the Soft Peach accent.",
  "colorVariant": "FIDELITY",
  "overridePrimaryColor": "#442a22",
  "overrideSecondaryColor": "#ffdbd0",
  "overrideTertiaryColor": "#4a6361",
  "overrideNeutralColor": "#1c1a18",
  "spacingScale": 2,
  "typography": {
    "body-lg": {
      "fontFamily": "Manrope",
      "fontSize": "17px",
      "fontWeight": "400",
      "lineHeight": "24px"
    },
    "caption": {
      "fontFamily": "Manrope",
      "fontSize": "13px",
      "fontWeight": "400",
      "lineHeight": "18px"
    },
    "display-lg": {
      "fontFamily": "Newsreader",
      "fontSize": "32px",
      "fontWeight": "600",
      "lineHeight": "40px",
      "letterSpacing": "-0.01em"
    },
    "headline-md": {
      "fontFamily": "Newsreader",
      "fontSize": "24px",
      "fontWeight": "500",
      "lineHeight": "32px"
    },
    "label-md": {
      "fontFamily": "Manrope",
      "fontSize": "15px",
      "fontWeight": "500",
      "lineHeight": "20px"
    },
    "overline": {
      "fontFamily": "Manrope",
      "fontSize": "12px",
      "fontWeight": "600",
      "lineHeight": "16px",
      "letterSpacing": "0.1em"
    },
    "stats": {
      "fontFamily": "Manrope",
      "fontSize": "17px",
      "fontWeight": "400"
    },
    "title-sm": {
      "fontFamily": "Newsreader",
      "fontSize": "20px",
      "fontWeight": "500",
      "lineHeight": "28px"
    }
  },
  "spacing": {
    "gutter": "16px",
    "margin-screen": "20px",
    "padding-card": "16px",
    "padding-input-h": "16px",
    "padding-input-v": "12px",
    "unit": "8px"
  },
  "headlineFontFamily": "Newsreader",
  "bodyFontFamily": "Manrope",
  "labelFontFamily": "Manrope"
}
```

## Screens exported

| # | Title | Screen ID | Size | Files |
|---|---|---|---|---|
| 1 | Inbox | `eb611c74853e4f9a9e3fb384847f43b7` | 780×1850 | `01-inbox.html`, `01-inbox.png` |
| 2 | Chat mit Mia | `3d854430354f43ff97551e739e833b27` | 780×1768 | `02-chat-mit-mia.html`, `02-chat-mit-mia.png` |
| 3 | Willkommen bei Trappist | `ab46036ed49c494b846f73234edbc72f` | 780×1768 | `03-willkommen-bei-trappist.html`, `03-willkommen-bei-trappist.png` |
| 4 | Anmelden | `7b4323a4c0b340b59a8261c74365db66` | 780×1768 | `04-anmelden.html`, `04-anmelden.png` |
| 5 | Foto hinzufügen | `c87bc014edee41b182df8f46f610a923` | 780×1768 | `05-foto-hinzuf-gen.html`, `05-foto-hinzuf-gen.png` |
| 6 | Willkommen | `15912d1bcc3e4c56a8bdc8b4f6086e3b` | 780×1768 | `06-willkommen.html`, `06-willkommen.png` |
| 7 | Mein Profil | `f53dfbda53d24cdb8565bd0f5bea7610` | 780×2184 | `07-mein-profil.html`, `07-mein-profil.png` |
| 8 | Konto erstellen | `f877d2ccf6b64d05af26e9fc1d1b8587` | 780×1768 | `08-konto-erstellen.html`, `08-konto-erstellen.png` |
| 9 | Profil-Sheet | `8878d8a4a6204bdebcfc3df540480339` | 780×1896 | `09-profil-sheet.html`, `09-profil-sheet.png` |
| 10 | Karte | `e3d1d65eb33041df8e133a7bf90134fd` | 780×2024 | `10-karte.html`, `10-karte.png` |

## Reconciliation with `docs/DESIGN.md`

`docs/DESIGN.md` is the authored source of truth. This export is a **starting point**, not a mirror
and not a spec: the Stitch screens are directional for layout and structure, some are partially
broken, and nothing here should be copied verbatim into the app. We iterate on the designs from
here in the repo; the design system is deliberately *not* synced back up to Stitch.

Agreeing today: `accent #442A22` (Stitch `primary_container`), `accentSoft #FFDBD0`
(`secondary_container`), `inkMuted #504441` (`on_surface_variant`), `inkFaint #827470` (`outline`),
`outline #D4C3BE` (`outline_variant`), `error #BA1A1A` / `errorSoft #FFDAD6`, and white cards.

Differing, in practice negligibly:

| Role | `DESIGN.md` | Stitch | Difference |
|---|---|---|---|
| Screen background | `#F9F7F4` (hue 36°, chroma 5/255) | `#fff8f4` (hue 22°, chroma 11/255) | max 6/255 per channel |
| Surface ramp | `#F3F0EC` `#ECE8E3` `#E5E0DA` | `#f9f2ef` `#f3ede9` `#ede7e3` `#e7e1de` | max 6–9/255, Stitch marginally lighter |
| Body text | `ink #1C1A18` | `on_surface #1d1b19` | 1/255 |
| On accent-soft | `onAccentSoft #2C160E` | `primary #2c160f` | 1/255 |

Both surface ramps are warm off-whites in the orange band at very low chroma; the gap is not
visible side by side and needs no decision. Use the `DESIGN.md` values, because
`app/src/theme/colors.ts` already does.

Worth knowing if the design system is ever pushed up: Stitch does not accept a fixed palette.
`namedColors` is derived from `theme.customColor` plus `colorVariant` and the optional
`override*Color` seeds, and free-form guidance goes in `theme.designMd`.
