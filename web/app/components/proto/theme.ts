/**
 * Dev-only design playground (see `app/pages/prototype.vue`).
 *
 * Every axis is a set of overrides for the Tailwind v4 theme variables that the
 * generated tokens define on `:root`. Because the utilities compile to
 * `var(--color-accent)` / `var(--radius-lg)` / `var(--font-serif)`, putting the
 * overrides on a wrapper element re-themes everything inside it, live.
 *
 * Nothing here is production code: the moment a decision is made, the winning
 * values go into `design/tokens.json` and this file dies with the route.
 */

export interface Palette {
  key: string
  label: string
  note: string
  colors: Record<string, string>
}

/** Role → CSS custom property, in the order the token panel shows them. */
export const colorVars: Record<string, string> = {
  surface: '--color-surface',
  surfaceLowest: '--color-surface-lowest',
  surfaceLow: '--color-surface-low',
  surfaceContainer: '--color-surface-container',
  surfaceHigh: '--color-surface-high',
  ink: '--color-ink',
  inkMuted: '--color-ink-muted',
  inkFaint: '--color-ink-faint',
  outline: '--color-outline',
  accent: '--color-accent',
  onAccent: '--color-on-accent',
  accentSoft: '--color-accent-soft',
  onAccentSoft: '--color-on-accent-soft',
  mapWater: '--color-map-water',
}

export const palettes: Palette[] = [
  {
    key: 'papier',
    label: 'Papier',
    note: 'docs/DESIGN.md, unverändert. Warmes Off-White, dunkelbrauner Akzent.',
    colors: {
      surface: '#F9F7F4',
      surfaceLowest: '#FFFFFF',
      surfaceLow: '#F3F0EC',
      surfaceContainer: '#ECE8E3',
      surfaceHigh: '#E5E0DA',
      ink: '#1C1A18',
      inkMuted: '#504441',
      inkFaint: '#827470',
      outline: '#D4C3BE',
      accent: '#442A22',
      onAccent: '#FFFFFF',
      accentSoft: '#FFDBD0',
      onAccentSoft: '#2C160E',
      mapWater: '#E3E8E7',
    },
  },
  {
    key: 'rose',
    label: 'Rosé',
    note: 'Stitch-Flächen (docs/stitch), rosiger. Gleicher Akzent, pinkerer Soft-Ton.',
    colors: {
      surface: '#FFF8F4',
      surfaceLowest: '#FFFFFF',
      surfaceLow: '#F9F2EF',
      surfaceContainer: '#F3EDE9',
      surfaceHigh: '#EDE7E3',
      ink: '#1D1B19',
      inkMuted: '#504441',
      inkFaint: '#827470',
      outline: '#D4C3BE',
      accent: '#442A22',
      onAccent: '#FFFFFF',
      accentSoft: '#FCDCDC',
      onAccentSoft: '#2C160E',
      mapWater: '#E8E4E6',
    },
  },
  {
    key: 'terrakotta',
    label: 'Terrakotta',
    note: 'DESIGN.md-Flächen, warmer Ziegel-Akzent. Weiß darauf 6,2:1.',
    colors: {
      surface: '#F9F7F4',
      surfaceLowest: '#FFFFFF',
      surfaceLow: '#F3F0EC',
      surfaceContainer: '#ECE8E3',
      surfaceHigh: '#E5E0DA',
      ink: '#1C1A18',
      inkMuted: '#504441',
      inkFaint: '#827470',
      outline: '#D4C3BE',
      accent: '#9A4A32',
      onAccent: '#FFFFFF',
      accentSoft: '#F8DFD4',
      onAccentSoft: '#3A1E12',
      mapWater: '#E3E8E7',
    },
  },
  {
    key: 'salbei',
    label: 'Salbei',
    note: 'DESIGN.md-Flächen, tiefes Salbei-Teal aus der success-Familie. Weiß darauf 8,6:1.',
    colors: {
      surface: '#F9F7F4',
      surfaceLowest: '#FFFFFF',
      surfaceLow: '#F3F0EC',
      surfaceContainer: '#ECE8E3',
      surfaceHigh: '#E5E0DA',
      ink: '#1C1A18',
      inkMuted: '#504441',
      inkFaint: '#827470',
      outline: '#D4C3BE',
      accent: '#35514E',
      onAccent: '#FFFFFF',
      accentSoft: '#D7E6E2',
      onAccentSoft: '#17302D',
      mapWater: '#E1E8E6',
    },
  },
  {
    key: 'bookretreats',
    label: 'Bookretreats',
    note: 'Aus der Messe-Karte: kühles Papier, blasses Periwinkle, Marine-Tinte. Weiß auf Akzent 7,9:1.',
    colors: {
      surface: '#F7F9FC',
      surfaceLowest: '#FFFFFF',
      surfaceLow: '#F0F3F9',
      surfaceContainer: '#E7ECF5',
      surfaceHigh: '#DDE3EE',
      ink: '#262A3A',
      inkMuted: '#545A6C',
      inkFaint: '#79839D',
      outline: '#B6BDCE',
      accent: '#3E5081',
      onAccent: '#FFFFFF',
      accentSoft: '#DCE6F2',
      onAccentSoft: '#32384C',
      mapWater: '#D5E2F2',
    },
  },
]

export interface RadiusSet {
  key: string
  label: string
  note: string
  radii: Record<string, string>
}

/** Buttons and chips stay pills in both sets — only containers get crisper. */
export const radiusSets: RadiusSet[] = [
  {
    key: 'weich',
    label: 'Weich',
    note: 'docs/DESIGN.md: Karten 16, Inputs 12, Sheets 24.',
    radii: { sm: '8px', md: '12px', lg: '16px', xl: '24px', bubble: '22px', 'sheet-large': '28px', pill: '999px' },
  },
  {
    key: 'klar',
    label: 'Klar',
    note: 'Ungefähr halbiert: Karten 8, Inputs 6, Sheets 12. Buttons und Chips bleiben Pillen.',
    radii: { sm: '4px', md: '6px', lg: '8px', xl: '12px', bubble: '10px', 'sheet-large': '14px', pill: '999px' },
  },
]

export interface HeadingSet {
  key: string
  label: string
  note: string
  serif: string
}

const MANROPE = "'Manrope', ui-sans-serif, system-ui, sans-serif"
const POPPINS = "'Poppins', ui-sans-serif, system-ui, sans-serif"
const LORA = "'Lora', ui-serif, Georgia, serif"

export const headingSets: HeadingSet[] = [
  { key: 'serif', label: 'Serif', note: 'Newsreader für Namen, Titel, Headings.', serif: "'Newsreader', ui-serif, Georgia, serif" },
  { key: 'sans', label: 'Sans', note: 'Manrope überall, kein Serif.', serif: MANROPE },
]

export interface StyleSet {
  key: string
  label: string
  note: string
  /** The pairing the token panel shows while this style is active. */
  pairing: { serif: string; sans: string; why: string }
}

/**
 * The design language, independent of the palette. `briefpapier` is the flyer:
 * dashed cards, outlined pills, callouts with an accent bar, ✦ lists, a bow
 * ornament and pinstripes.
 */
export const styleSets: StyleSet[] = [
  {
    key: 'standard',
    label: 'Standard',
    note: 'docs/DESIGN.md: Newsreader + Manrope, Haarlinien-Karten, gefüllte Chips.',
    pairing: {
      serif: 'Newsreader',
      sans: 'Manrope',
      why: 'Unverändert aus docs/DESIGN.md §3.',
    },
  },
  {
    key: 'briefpapier',
    label: 'Briefpapier',
    note: 'Messe-Karte: Lora kursiv für Namen und Titel, Poppins für Zahlen und Labels, gestrichelte Karten, ✦-Listen, Schleife.',
    pairing: {
      serif: 'Lora',
      sans: 'Poppins',
      why: 'Lora traf die Flyer-Buchstaben am genauesten: gleiche große x-Höhe, gleich moderater Strichkontrast, gerundet-gekehlte Serifen und dieselbe pinselige Kursive (k-Bein, r-Arm, schräge t-Köpfe).',
    },
  },
]

export interface TabBarSet {
  key: string
  label: string
  note: string
}

export const tabBarSets: TabBarSet[] = [
  { key: 'schwebend', label: 'Schwebend', note: 'Schwebende Pille, 92 % deckend über 12 pt Blur — das einzige transluzente Element.' },
  { key: 'flach', label: 'Flach', note: 'Volle Breite, deckend, Haarlinie oben. iOS-Standard.' },
]

export interface TypeRole {
  name: string
  family: 'serif' | 'sans'
  size: number
  line: number
  weight: number
  tracking: string
  sample: string
}

export const typeScale: TypeRole[] = [
  { name: 'display', family: 'serif', size: 32, line: 40, weight: 500, tracking: '−0,3', sample: 'Deine Karte' },
  { name: 'title', family: 'serif', size: 24, line: 32, weight: 500, tracking: '0', sample: 'Clara Behrens' },
  { name: 'heading', family: 'serif', size: 20, line: 28, weight: 600, tracking: '0', sample: 'Deine Top 3' },
  { name: 'body', family: 'sans', size: 17, line: 24, weight: 400, tracking: '0', sample: 'Immer auf der Suche nach Büchern.' },
  { name: 'bodyStrong', family: 'sans', size: 17, line: 24, weight: 600, tracking: '0', sample: '+49 151 2345 6789' },
  { name: 'label', family: 'sans', size: 15, line: 20, weight: 500, tracking: '0', sample: 'Verbinden' },
  { name: 'caption', family: 'sans', size: 13, line: 18, weight: 500, tracking: '+0,1', sample: '34 · Leipzig' },
  { name: 'overline', family: 'sans', size: 12, line: 16, weight: 600, tracking: '+0,8', sample: 'WOCHENENDEN' },
]

export const spacingScale = [
  { name: 'xs', value: 4 },
  { name: 'sm', value: 8 },
  { name: 'md', value: 16 },
  { name: 'lg', value: 24 },
  { name: 'xl', value: 32 },
  { name: 'xxl', value: 48 },
  { name: 'screen', value: 20 },
]

/** The inline style object for the wrapper element around the frames. */
export function themeStyle(
  palette: Palette,
  radius: RadiusSet,
  heading: HeadingSet,
  style_: StyleSet,
): Record<string, string> {
  const style: Record<string, string> = {}
  for (const [role, cssVar] of Object.entries(colorVars)) {
    const value = palette.colors[role]
    if (value) style[cssVar] = value
  }
  for (const [name, value] of Object.entries(radius.radii)) style[`--radius-${name}`] = value

  const brief = style_.key === 'briefpapier'
  // Briefpapier swaps the whole pairing. The Überschriften axis keeps its
  // meaning: "Sans" means no serif, so headings fall back to the sans of the
  // active style instead of Newsreader's replacement.
  style['--font-sans'] = brief ? POPPINS : MANROPE
  style['--font-serif'] = brief ? (heading.key === 'serif' ? LORA : POPPINS) : heading.serif
  return style
}
