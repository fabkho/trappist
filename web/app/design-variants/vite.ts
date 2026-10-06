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

/** Original (under app/) → its B and/or C version (under app/design-variants/). */
const PAIRS: Record<string, { b?: string; c?: string }> = {
  'components/profile/ProfileBody.vue': { b: 'design-variants/b/profile/BProfileBody.vue', c: 'design-variants/c/profile/CProfileBody.vue' },
  'components/shell/ShellTabBar.vue': { c: 'design-variants/c/shell/CTabBar.vue' },
  'components/member/MemberSheet.vue': { c: 'design-variants/c/member/CMemberSheet.vue' },
  'layouts/tabs.vue': { c: 'design-variants/c/shell/CTabsLayout.vue' },
  'pages/sign-in.vue': { c: 'design-variants/c/pages/CSignInPage.vue' },
  'pages/verify.vue': { c: 'design-variants/c/pages/CVerifyPage.vue' },
  'pages/karte.vue': { c: 'design-variants/c/pages/CKartePage.vue' },
  'pages/profil/index.vue': { b: 'design-variants/b/pages/BProfilPage.vue', c: 'design-variants/c/pages/CProfilPage.vue' },
  'pages/inbox/index.vue': { b: 'design-variants/b/pages/BFriendsPage.vue', c: 'design-variants/c/pages/CFriendsPage.vue' },
  'pages/inbox/[id].vue': { b: 'design-variants/b/pages/BChatPage.vue', c: 'design-variants/c/pages/CChatPage.vue' },
  'pages/profil/bearbeiten/index.vue': { b: 'design-variants/b/pages/BBearbeitenPage.vue', c: 'design-variants/c/pages/CBearbeitenPage.vue' },
  'pages/profil/einstellungen/index.vue': { b: 'design-variants/b/pages/BEinstellungenPage.vue', c: 'design-variants/c/pages/CEinstellungenPage.vue' },
  'pages/orga/index.vue': { b: 'design-variants/b/pages/BOrgaPage.vue', c: 'design-variants/c/pages/COrgaPage.vue' },
  'pages/orga/wochenenden/index.vue': { b: 'design-variants/b/pages/BOrgaWochenendenPage.vue' },
  'pages/orga/mitglieder/index.vue': { b: 'design-variants/b/pages/BOrgaMitgliederPage.vue' },
}

const SWITCH = '\0design-layout:'

export function designLayoutSwitch(): Plugin {
  const state = app('design-variants/state.ts')
  const pairs = new Map(
    Object.entries(PAIRS).map(([original, alt]) => [
      app(original),
      { b: alt.b ? app(alt.b) : null, c: alt.c ? app(alt.c) : null },
    ]),
  )
  const alternatives = new Set([...pairs.values()].flatMap((alt) => [alt.b, alt.c]).filter(Boolean))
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
      const alt = pairs.get(original)!
      return [
        `import { defineComponent, h } from 'vue'`,
        `import Original from ${JSON.stringify(original)}`,
        alt.b ? `import B from ${JSON.stringify(alt.b)}` : `const B = Original`,
        alt.c ? `import C from ${JSON.stringify(alt.c)}` : `const C = Original`,
        `import { designLayout } from ${JSON.stringify(state)}`,
        `export default defineComponent({`,
        `  name: 'DesignLayoutSwitch',`,
        `  inheritAttrs: false,`,
        `  setup(_, { attrs, slots }) {`,
        `    return () => h(designLayout.value === 'b' ? B : designLayout.value === 'c' ? C : Original, attrs, slots)`,
        `  },`,
        `})`,
      ].join('\n')
    },
  }
}
