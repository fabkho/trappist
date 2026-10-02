/**
 * Runde 2 — the design variants the final look is picked from.
 *
 * All of them share the **Bookretreats** palette (exact values in
 * `components/proto/theme.ts`), light only, soft corners, floating tab bar.
 * They differ only in how much of the flyer ("Briefpapier") language they carry:
 *
 * - `v1` **Klar** — docs/DESIGN.md as written: Newsreader + Manrope, solid
 *   hairline cards with a soft shadow, filled chips, no ornaments.
 * - `v2` **Briefpapier** — the flyer in full: Lora italic titles, Poppins UI,
 *   dashed cards, outlined chips, ✦ bullets, rule-flanked overlines, callouts
 *   with a left accent bar, the bow above key titles, pinstripes sparingly.
 * - `v3` **Mitte** — V1's structure with the flyer's typography and only the
 *   motifs that carry meaning: ✦ bullets, rule-flanked overlines, the bow on
 *   the sign-in screen and the wizard's done screen, the callout bar only for
 *   "Über mich". Solid cards, filled chips.
 * - `v4` **Feinschliff** — V3, two corrections after the review: the
 *   rule-flanked overline is kept for **form labels only** (where it reads as
 *   "answer this"), section marks get their own calm label; "Mein Profil" is
 *   rebuilt in the Inbox's Bento tiles, and Einstellungen keeps V1's quiet
 *   grouped rows.
 *
 * A screen component is written **once** and renders every variant: read the
 * active variant with `useVariant()` and branch on `variant.motifs.*`. The
 * variant is provided per device frame (`kit/Frame.vue`), never globally, so the
 * comparison view can put the same screen next to itself four times.
 */
import type { ComputedRef, InjectionKey, Ref } from 'vue'
import { computed, inject, provide } from 'vue'
import { colorVars, palettes, radiusSets } from '~/components/proto/theme'

export type VariantKey = 'v1' | 'v2' | 'v3' | 'v4'

export interface VariantMotifs {
  /** Cards, tiles and resting input fields are drawn with a dashed hairline. */
  dashed: boolean
  /** Chips are outlined pills at rest instead of filled ones. */
  outlinedChips: boolean
  /** List markers are the ✦ sparkle instead of a number or nothing. */
  sparkle: boolean
  /**
   * Where the overline is drawn in the accent between two hairlines:
   * `'all'` every mark, `'fields'` only form labels (`<Overline kind="field">`)
   * — section marks then use the variant's calm section label — `'none'` never.
   */
  ruledOverlines: 'none' | 'fields' | 'all'
  /** `signature` = only where a screen explicitly asks for it (`<Bow signature />`). */
  bow: 'none' | 'signature' | 'always'
  /** `emphasis` = only where a screen marks the callout (`<Callout emphasis>`). */
  calloutBar: 'none' | 'emphasis' | 'always'
  /** A narrow pinstripe band may sit at the top edge of a screen. */
  pinstripes: boolean
  /** Names, titles and headings are set in italic. */
  italicHeadings: boolean
  /** Running prose is set in the serif (the flyer letter), not in the UI sans. */
  serifProse: boolean
}

export interface Variant {
  key: VariantKey
  /** Short name, as the switch shows it. */
  label: string
  /** One sentence for the controls, German. */
  note: string
  fonts: { serif: string; sans: string }
  motifs: VariantMotifs
}

const MANROPE = "'Manrope', ui-sans-serif, system-ui, sans-serif"
const POPPINS = "'Poppins', ui-sans-serif, system-ui, sans-serif"
const NEWSREADER = "'Newsreader', ui-serif, Georgia, serif"
const LORA = "'Lora', ui-serif, Georgia, serif"

export const variants: Variant[] = [
  {
    key: 'v1',
    label: 'Klar',
    note: 'docs/DESIGN.md unverändert: Newsreader und Manrope, solide Haarlinien-Karten, gefüllte Chips, keine Ornamente.',
    fonts: { serif: NEWSREADER, sans: MANROPE },
    motifs: {
      dashed: false,
      outlinedChips: false,
      sparkle: false,
      ruledOverlines: 'none',
      bow: 'none',
      calloutBar: 'none',
      pinstripes: false,
      italicHeadings: false,
      serifProse: false,
    },
  },
  {
    key: 'v2',
    label: 'Briefpapier',
    note: 'Die Flyer-Sprache ganz: Lora kursiv, Poppins, gestrichelte Karten, Outline-Chips, ✦-Listen, Schleife, Nadelstreifen.',
    fonts: { serif: LORA, sans: POPPINS },
    motifs: {
      dashed: true,
      outlinedChips: true,
      sparkle: true,
      ruledOverlines: 'all',
      bow: 'always',
      calloutBar: 'always',
      pinstripes: true,
      italicHeadings: true,
      serifProse: true,
    },
  },
  {
    key: 'v3',
    label: 'Mitte',
    note: 'Struktur von Klar, Typografie vom Flyer: Lora kursiv und Poppins, ✦-Listen, Overlines zwischen Linien, Schleife nur an zwei Stellen.',
    fonts: { serif: LORA, sans: POPPINS },
    motifs: {
      dashed: false,
      outlinedChips: false,
      sparkle: true,
      ruledOverlines: 'all',
      bow: 'signature',
      calloutBar: 'emphasis',
      pinstripes: false,
      italicHeadings: true,
      serifProse: false,
    },
  },
  {
    key: 'v4',
    label: 'Feinschliff',
    note: 'Mitte, nachgeschärft: Linien-Overline nur noch an Formularfeldern, ruhige Abschnittsmarken sonst, Mein Profil in den Kacheln der Inbox, Einstellungen so ruhig wie in Klar.',
    fonts: { serif: LORA, sans: POPPINS },
    motifs: {
      dashed: false,
      outlinedChips: false,
      sparkle: true,
      ruledOverlines: 'fields',
      bow: 'signature',
      calloutBar: 'emphasis',
      pinstripes: false,
      italicHeadings: true,
      serifProse: false,
    },
  },
]

/**
 * Entschieden: **V4 Feinschliff**. Die Seite zeigt sie, wenn kein `?v=` in der
 * Adresse steht. V1 bis V3 bleiben über `?v=v1` erreichbar.
 */
export const defaultVariant: Variant = variants.find((variant) => variant.key === 'v4') ?? variants[0]!

export function variantByKey(key: unknown): Variant {
  return variants.find((variant) => variant.key === key) ?? defaultVariant
}

/**
 * The inline style for the element that wraps a frame: the Bookretreats palette
 * (identical in all three variants), the soft corner set, and the variant's two
 * font families. Everything inside compiles to `var(--color-…)` / `var(--font-…)`,
 * so this re-themes a subtree without touching the app's own tokens.
 */
export function variantStyle(variant: Variant): Record<string, string> {
  const style: Record<string, string> = {}
  const palette = palettes.find((entry) => entry.key === 'bookretreats')!
  for (const [role, cssVar] of Object.entries(colorVars)) {
    const value = palette.colors[role]
    if (value) style[cssVar] = value
  }
  const radius = radiusSets.find((entry) => entry.key === 'weich')!
  for (const [name, value] of Object.entries(radius.radii)) style[`--radius-${name}`] = value

  style['--font-serif'] = variant.fonts.serif
  style['--font-sans'] = variant.fonts.sans
  return style
}

const variantKey: InjectionKey<ComputedRef<Variant>> = Symbol('proto-c-variant')

/** Called by `kit/Frame.vue` once per frame. Screens never call this. */
export function provideVariant(source: Ref<Variant> | ComputedRef<Variant>) {
  provide(
    variantKey,
    computed(() => source.value),
  )
}

/** The variant of the frame this component is rendered in. */
export function useVariant(): ComputedRef<Variant> {
  const injected = inject(variantKey, undefined)
  return computed(() => injected?.value ?? defaultVariant)
}

/** The motifs of the current frame, for terse `v-if="motifs.sparkle"` reads. */
export function useMotifs(): ComputedRef<VariantMotifs> {
  const variant = useVariant()
  return computed(() => variant.value.motifs)
}

/**
 * The few class strings that differ between the variants, so a screen writes
 * `:class="card"` instead of repeating the same ternary everywhere.
 */
export function useVariantClasses() {
  const variant = useVariant()
  const motifs = computed(() => variant.value.motifs)
  return {
    variant,
    motifs,
    /** Resting card: hairline + soft shadow, or the flyer's dashed outline. */
    card: computed(() =>
      motifs.value.dashed
        ? 'rounded-lg border border-dashed border-outline bg-surface-lowest'
        : 'rounded-lg border-[0.5px] border-outline/50 bg-surface-lowest shadow-card',
    ),
    /** Names, screen titles, headings. */
    heading: computed(() => (motifs.value.italicHeadings ? 'font-serif italic' : 'font-serif')),
    /** Running prose — serif only where the flyer letter is carried in full. */
    prose: computed(() => (motifs.value.serifProse ? 'font-serif leading-[26px]' : '')),
  }
}
