/**
 * Which way a change of page goes (docs/MOTION.md, Push), framework-free so
 * Vitest pins it. A screen pushed from another one lies under its path
 * (`/profil` → `/profil/einstellungen`, `/friends` → `/friends/<id>`): going down
 * that path is a push, going up it (Back always goes to the parent) is a back.
 * Everything else changes at once: one tab to another (tabs are places, not a
 * sequence), a query (`?mitglied=` opens the member sheet), the way in, and
 * pages of two different trees. A page whose path does not lie under the page it
 * is pushed from names that page (`definePageMeta({ pushParent })`): it then
 * counts as lying under it (`pushPath`).
 */
export type PushDirection = 'push' | 'back'

export function pushDirection(to: string, from: string): PushDirection | null {
  const target = trim(to)
  const origin = trim(from)
  if (target === origin) return null
  if (target.startsWith(`${origin}/`)) return 'push'
  if (origin.startsWith(`${target}/`)) return 'back'
  return null
}

/** A trailing slash (Cloudflare Pages adds one to a folder) is the same page. */
const trim = (path: string) => (path.length > 1 ? path.replace(/\/+$/, '') : path)

/** Where a page lies for the push: its path, or under its `pushParent` when it names one. */
export function pushPath(path: string, pushParent?: unknown): string {
  return typeof pushParent === 'string' ? `${trim(pushParent)}/${trim(path).split('/').pop()}` : path
}
