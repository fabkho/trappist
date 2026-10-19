import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { layerFiles } from '@fabkho/ui/testing/contract.mjs'

/**
 * Every package the app imports is pre-bundled up front (`vite.optimizeDeps.include`,
 * nuxt.config.ts). Otherwise Vite finds it when the first page that imports it loads, re-optimises
 * and invalidates the dependency hash of everything already served: the page being opened then fails
 * with "Importing a module script failed". On a checkout whose Vite cache is cold (a fresh worktree)
 * that hit whichever Playwright flow was starting at that moment, in the first full `pnpm e2e`
 * only (docs/CI.md, "The first e2e run"). No stack needed.
 */

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))

/**
 * The shared UI base the app extends (node_modules/@fabkho/ui, or the checkout `UI_LAYER` names): its source
 * reaches the browser too, so what it imports is scanned like the app's own (not its tests or tooling).
 */
const uiBase = () => layerFiles(process.env.UI_LAYER || here('../node_modules/@fabkho/ui')).filter((file) => /\.(vue|ts)$/.test(file))

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sources(path)
    return /\.(vue|ts)$/.test(name) ? [path] : []
  })
}

/**
 * Nuxt pre-bundles these itself; `node:` and type-only imports never reach the browser. `@fabkho/ui` is the
 * layer, source Vite compiles with the app (`@fabkho/ui/pure/voice`, the base's Node-safe utils that the data
 * layer imports), not a dependency to pre-bundle; what it imports itself is scanned below (`uiBase`).
 */
const NUXT_OWN = new Set(['vue', 'vue-router', 'pinia', '@nuxt/schema', '@fabkho/ui'])

/** The package a bare import names (`@supabase/supabase-js`, `maplibre-gl/dist/x.css` → `maplibre-gl`). */
function packageOf(specifier: string): string {
  const [first, second] = specifier.split('/')
  return first.startsWith('@') ? `${first}/${second}` : first
}

describe('the browser dependencies', () => {
  it('are all pre-bundled, so the dev server never re-optimises mid-run', () => {
    const config = readFileSync(here('../nuxt.config.ts'), 'utf8')
    // `'@fabkho/ui > thumbhash'` (the base's own dependency, which pnpm does not hoist to the app) lists `thumbhash`.
    const listed = new Set(
      [...(config.match(/optimizeDeps:\s*\{\s*include:\s*\[([^\]]*)\]/)?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]!.split('>').pop()!.trim()),
    )
    expect(listed.size).toBeGreaterThan(0)

    const used = new Set<string>()
    for (const file of [...sources(here('../app')), ...uiBase()]) {
      for (const [, specifier] of readFileSync(file, 'utf8').matchAll(/\b(?:from|import)\s+'([^']+)'/g)) {
        if (/^(\.|~|@\/|#|node:)/.test(specifier)) continue
        const pkg = packageOf(specifier)
        if (!NUXT_OWN.has(pkg)) used.add(pkg)
      }
    }

    expect([...used].filter((pkg) => !listed.has(pkg)).sort()).toEqual([])
  })
})
