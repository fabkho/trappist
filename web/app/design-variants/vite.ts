import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'

/**
 * Dev only (nuxt.config.ts `$development.vite.plugins`): design language B's components
 * stand in for the app's own while `?layout=b` is on, without touching a line of them.
 *
 * Every import of a file listed in `PAIRS` (a page through the routes, a component through
 * Nuxt's auto-import, any `import`) is answered with a small switch module instead, which
 * renders the original or its B version, whichever `designLayout` (state.ts) says, and passes
 * attributes and slots through. The switch itself imports the original, so the original is
 * still the one module it always was; `definePageMeta` keeps coming from the original page
 * (Nuxt reads it with `?macro=true`, which this leaves alone). `pnpm build` never loads this.
 */
const app = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url))

/** Original (under app/) → its B version (under app/design-variants/b/). */
const PAIRS: Record<string, string> = {
  'components/profile/ProfileBody.vue': 'design-variants/b/profile/BProfileBody.vue',
  'pages/profil/index.vue': 'design-variants/b/pages/BProfilPage.vue',
  'pages/inbox/index.vue': 'design-variants/b/pages/BFriendsPage.vue',
  'pages/inbox/[id].vue': 'design-variants/b/pages/BChatPage.vue',
  'pages/profil/bearbeiten/index.vue': 'design-variants/b/pages/BBearbeitenPage.vue',
  'pages/profil/einstellungen/index.vue': 'design-variants/b/pages/BEinstellungenPage.vue',
  'pages/orga/index.vue': 'design-variants/b/pages/BOrgaPage.vue',
  'pages/orga/wochenenden/index.vue': 'design-variants/b/pages/BOrgaWochenendenPage.vue',
  'pages/orga/mitglieder/index.vue': 'design-variants/b/pages/BOrgaMitgliederPage.vue',
}

const SWITCH = '\0design-layout:'

export function designLayoutSwitch(): Plugin {
  const state = app('design-variants/state.ts')
  const pairs = new Map(Object.entries(PAIRS).map(([original, b]) => [app(original), app(b)]))
  const alternatives = new Set(pairs.values())
  return {
    name: 'design-variants:layout-switch',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (!importer || importer.startsWith(SWITCH) || source.startsWith(SWITCH) || source.includes('?')) return null
      if (alternatives.has(importer.split('?')[0]!)) return null
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true })
      if (!resolved || resolved.id.includes('?') || !pairs.has(resolved.id)) return null
      return SWITCH + resolved.id
    },
    load(id) {
      if (!id.startsWith(SWITCH)) return null
      const original = id.slice(SWITCH.length)
      const b = pairs.get(original)!
      return [
        `import { defineComponent, h } from 'vue'`,
        `import Original from ${JSON.stringify(original)}`,
        `import Alternative from ${JSON.stringify(b)}`,
        `import { designLayout } from ${JSON.stringify(state)}`,
        `export default defineComponent({`,
        `  name: 'DesignLayoutSwitch',`,
        `  inheritAttrs: false,`,
        `  setup(_, { attrs, slots }) {`,
        `    return () => h(designLayout.value === 'b' ? Alternative : Original, attrs, slots)`,
        `  },`,
        `})`,
      ].join('\n')
    },
  }
}
