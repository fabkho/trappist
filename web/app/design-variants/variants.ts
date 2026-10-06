/**
 * Design variants of the real app (docs/design-variants/README.md): each one an
 * override of the generated tokens under `html[data-theme="<key>"]`, plus a few
 * hooks keyed on the same attribute where a token can't say it. Dev only: the
 * plugin and the CSS are wired in through `$development` in nuxt.config.ts, so
 * `pnpm build` never sees them.
 */
export interface DesignVariant {
  key: string
  label: string
  /** One sentence, German, for the picker. */
  note: string
}

export const designVariants: DesignVariant[] = [
  { key: 'heute', label: 'Heute', note: 'Die Tokens von heute, unverändert: so sieht die App in Produktion aus.' },
  {
    key: 'feiner',
    label: 'Feiner',
    note: 'Heute, nachgeschärft: ruhigerer Kontrast, mehr Luft, feinere Haarlinien, weichere Schatten, einheitliche Radien.',
  },
  {
    key: 'briefpapier',
    label: 'Briefpapier',
    note: 'Mehr Flyer: Papierfläche des Icons, das Periwinkle der Schleife, etwas mehr Lora.',
  },
  {
    key: 'libellus',
    label: 'Libellus',
    note: 'Palette, Schrift und Komponenten-Charakter von Libellus auf den Screens von Bookretreats.',
  },
]

export const DEFAULT_VARIANT = 'heute'
export const STORAGE_KEY = 'bookretreats.designVariant'

export function isVariant(key: unknown): key is string {
  return typeof key === 'string' && designVariants.some((variant) => variant.key === key)
}
