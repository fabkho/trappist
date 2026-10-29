import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { layerContract } from '@fabkho/ui/testing/contract.mjs'
import { layerOverrides } from '@fabkho/ui/testing/overrides.mjs'

/**
 * The shared UI base (@fabkho/ui, its README: "The contract") against this app's tokens: it imports nothing from
 * the app, reads only variables the generated theme defines (or sets itself), has a colour for every cover cloth
 * and writes no curve of its own. The base's own tests (the layer's utils, its motion, the sheet's drag maths) run
 * in its repository. The decorations are the theme's: off in Papier and Blau. No stack needed.
 */

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const read = (path: string) => readFileSync(path, 'utf8')

describe('the UI base', () => {
  const found = layerContract({
    tokensCss: read(here('../app/assets/css/tokens.generated.css')),
    // The installed package by default; `UI_LAYER=/path/to/fabkho-ui` checks a local checkout instead.
    ...(process.env.UI_LAYER ? { root: process.env.UI_LAYER.replace(/\/?$/, '/') } : {}),
  })

  it('imports nothing from the app', () => {
    expect(found.importsFromApp).toEqual([])
  })

  it('reads only variables the app supplies (tokens.generated.css) or sets itself', () => {
    expect(found.missingVariables).toEqual([])
  })

  it('has a colour for every cloth a generated cover can pick', () => {
    expect(found.missingCloths).toEqual([])
  })

  it('writes no curve of its own: the tokens are the only place', () => {
    expect(found.rawCurves).toEqual([])
  })

  // Nuxt gives the app's own files priority over the base's: `app/components/ui/Cover.vue` here would silently replace `UiCover`.
  // The names this app replaces on purpose are listed; any other override (a forgotten copy) fails. None today.
  // `extends` must be a list: nuxt 4.6.3's dev server drops a scalar one, so the base never loads there, `#layers/ui`
  // stops resolving and every page stays blank — in `nuxt dev` only, which is why `check` (unit, stack, `nuxt generate`)
  // was green and the release's flows found it (1.30.0, run 40841424723; ui.config.ts carries the rest).
  it('is asked for as a list, which the dev server keeps', async () => {
    const { uiLayer } = await import('../ui.config')
    expect(uiLayer()).toEqual([process.env.UI_LAYER || '@fabkho/ui'])
  })

  it('overrides nothing of the base on purpose', () => {
    const overrides = layerOverrides({ app: fileURLToPath(new URL('../app', import.meta.url)), layer: process.env.UI_LAYER })
    expect(overrides.map((o) => `${o.name} (${o.outer})`)).toEqual([])
  })

  it('leaves the glow to the theme: off in Papier and Blau', () => {
    const tokens = JSON.parse(read(here('../../design/tokens.json')))
    expect(tokens.opacity.glow.$value).toEqual({ papier: 0, blau: 0 })
    expect(tokens.opacity.halo.$value).toEqual({ papier: 0, blau: 0 })
  })
})
