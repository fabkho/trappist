import datenschutz from './datenschutz.md?raw'
import impressum from './impressum.md?raw'
import nutzungsbedingungen from './nutzungsbedingungen.md?raw'
import { parseMarkdown, type Block } from './markdown'

/**
 * The legal pages (#22): Datenschutz, Nutzungsbedingungen, Impressum. The texts
 * are the Markdown files next to this module, bundled into the app (`?raw`), so
 * the pages open offline like the rest of the precached app and never ask the
 * network. How they are kept in step with bookretreats.de: `README.md` here.
 */
export const LEGAL_SLUGS = ['datenschutz', 'nutzungsbedingungen', 'impressum'] as const
export type LegalSlug = (typeof LEGAL_SLUGS)[number]

export type LegalDocument = {
  slug: LegalSlug
  /** The page's short title (nav bar, settings row). */
  title: string
  /** A draft shows the banner "Entwurf, noch nicht rechtsverbindlich". */
  draft: boolean
  /** "Stand:" — the day the text was last changed (YYYY-MM-DD). */
  updated: string
  markdown: string
  blocks: Block[]
}

const SOURCES: Record<LegalSlug, { title: string; draft: boolean; updated: string; markdown: string }> = {
  datenschutz: { title: 'Datenschutz', draft: false, updated: '2026-10-06', markdown: datenschutz },
  nutzungsbedingungen: { title: 'Nutzungsbedingungen', draft: false, updated: '2026-10-06', markdown: nutzungsbedingungen },
  impressum: { title: 'Impressum', draft: false, updated: '2026-10-06', markdown: impressum },
}

export const LEGAL_DOCUMENTS: Record<LegalSlug, LegalDocument> = Object.fromEntries(
  LEGAL_SLUGS.map((slug) => [slug, { slug, ...SOURCES[slug], blocks: parseMarkdown(SOURCES[slug].markdown) }]),
) as Record<LegalSlug, LegalDocument>

export function isLegalSlug(value: unknown): value is LegalSlug {
  return typeof value === 'string' && (LEGAL_SLUGS as readonly string[]).includes(value)
}

/** The in-app address of a legal page. */
export const legalPath = (slug: LegalSlug) => `/rechtliches/${slug}`

/** "3. Oktober 2026" for the "Stand:" line. */
export function legalDate(updated: string): string {
  const [y, m, d] = updated.split('-').map(Number)
  return new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(y!, m! - 1, d!)),
  )
}
