import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * Every package the app imports is pre-bundled up front (`vite.optimizeDeps.include`,
 * nuxt.config.ts). Otherwise Vite finds it when the first page that imports it loads, re-optimises
 * and invalidates the dependency hash of everything already served: the page being opened then fails
 * with "Importing a module script failed". On a checkout whose Vite cache is cold (a fresh worktree)
 * that hit whichever Playwright flow was starting at that moment, in the first full `pnpm e2e`
 * only (docs/CI.md, "The first e2e run"). No stack needed.
 */

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sources(path)
    return /\.(vue|ts)$/.test(name) ? [path] : []
  })
}

/** Nuxt pre-bundles these itself; `node:` and type-only imports never reach the browser. */
const NUXT_OWN = new Set(['vue', 'vue-router', 'pinia', '@nuxt/schema'])

/** The package a bare import names (`@supabase/supabase-js`, `maplibre-gl/dist/x.css` → `maplibre-gl`). */
function packageOf(specifier: string): string {
  const [first, second] = specifier.split('/')
  return first.startsWith('@') ? `${first}/${second}` : first
}

describe('the browser dependencies', () => {
  it('are all pre-bundled, so the dev server never re-optimises mid-run', () => {
    const config = readFileSync(here('../nuxt.config.ts'), 'utf8')
    const listed = new Set([...(config.match(/optimizeDeps:\s*\{\s*include:\s*\[([^\]]*)\]/)?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]))
    expect(listed.size).toBeGreaterThan(0)

    const used = new Set<string>()
    for (const file of [...sources(here('../app')), ...sources(here('../layers/ui'))]) {
      for (const [, specifier] of readFileSync(file, 'utf8').matchAll(/\b(?:from|import)\s+'([^']+)'/g)) {
        if (/^(\.|~|@\/|#|node:)/.test(specifier)) continue
        const pkg = packageOf(specifier)
        if (!NUXT_OWN.has(pkg)) used.add(pkg)
      }
    }

    expect([...used].filter((pkg) => !listed.has(pkg)).sort()).toEqual([])
  })
})
