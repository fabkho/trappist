<script setup lang="ts">
import Controls from '~/components/proto/Controls.vue'
import Frame from '~/components/proto/Frame.vue'
import ScreenChat from '~/components/proto/ScreenChat.vue'
import ScreenInbox from '~/components/proto/ScreenInbox.vue'
import ScreenMap from '~/components/proto/ScreenMap.vue'
import ScreenProfile from '~/components/proto/ScreenProfile.vue'
import ScreenSheet from '~/components/proto/ScreenSheet.vue'
import ScreenWizard from '~/components/proto/ScreenWizard.vue'
import Tokens from '~/components/proto/Tokens.vue'
import '~/components/proto/fonts'
import { stilKey } from '~/components/proto/stil'
import { headingSets, palettes, radiusSets, styleSets, tabBarSets, themeStyle } from '~/components/proto/theme'

/**
 * Designprobe — nur im Dev-Server. Die Route wird in `nuxt.config.ts` aus dem
 * Produktionsbuild entfernt, die globale Middleware lässt sie im Dev durch.
 *
 * Alle fünf Achsen schreiben in die Query, damit eine Kombination teilbar und
 * nach dem Neuladen noch da ist: `/prototype?p=salbei&h=sans&c=klar&t=flach&s=briefpapier`.
 */
useHead({ title: 'Trappist — Designprobe' })

const route = useRoute()
const router = useRouter()

const axes = {
  palette: { param: 'p', options: palettes },
  heading: { param: 'h', options: headingSets },
  radius: { param: 'c', options: radiusSets },
  tabBar: { param: 't', options: tabBarSets },
  stil: { param: 's', options: styleSets },
} as const

function current<T extends { key: string }>(options: readonly T[], param: string): T {
  const value = route.query[param]
  return options.find((option) => option.key === value) ?? options[0]!
}

const palette = computed(() => current(axes.palette.options, axes.palette.param))
const heading = computed(() => current(axes.heading.options, axes.heading.param))
const radius = computed(() => current(axes.radius.options, axes.radius.param))
const tabBar = computed(() => current(axes.tabBar.options, axes.tabBar.param))
const stil = computed(() => current(axes.stil.options, axes.stil.param))

const selection = computed(() => ({
  palette: palette.value.key,
  heading: heading.value.key,
  radius: radius.value.key,
  tabBar: tabBar.value.key,
  stil: stil.value.key,
}))

const style = computed(() => themeStyle(palette.value, radius.value, heading.value, stil.value))

// Eine Quelle für die Stil-Variante, an der alle Schirme darunter hängen.
provide(
  stilKey,
  computed(() => ({ brief: stil.value.key === 'briefpapier', serifHeadings: heading.value.key === 'serif' })),
)

const tokensOpen = computed(() => route.query.tokens === '1')

function select(axis: string, value: string) {
  const param = axes[axis as keyof typeof axes].param
  router.replace({ query: { ...route.query, [param]: value } })
}

function toggleTokens() {
  const query = { ...route.query }
  if (tokensOpen.value) delete query.tokens
  else query.tokens = '1'
  router.replace({ query })
}
</script>

<template>
  <div class="min-h-dvh bg-neutral-200 font-sans">
    <Controls :selection="selection" :tokens-open="tokensOpen" @select="select" @toggle-tokens="toggleTokens" />

    <!-- Alles unterhalb erbt die Theme-Variablen dieses Elements. -->
    <main :style="style" :data-stil="stil.key" class="px-6 py-7">
      <Tokens v-if="tokensOpen" :palette="palette" :radius="radius" :heading="heading" :stil="stil" />

      <div class="flex items-start gap-7 overflow-x-auto pb-6">
        <Frame :index="1" label="Profil-Assistent" caption="Bücher-Schritt">
          <ScreenWizard />
        </Frame>
        <Frame :index="2" label="Karte">
          <ScreenMap :tab-bar="tabBar.key" />
        </Frame>
        <Frame :index="3" label="Profil-Sheet" caption="über der Karte">
          <ScreenSheet :tab-bar="tabBar.key" />
        </Frame>
        <Frame :index="4" label="Inbox">
          <ScreenInbox :tab-bar="tabBar.key" />
        </Frame>
        <Frame :index="5" label="Chat">
          <ScreenChat />
        </Frame>
        <Frame :index="6" label="Mein Profil">
          <ScreenProfile :tab-bar="tabBar.key" />
        </Frame>
      </div>
    </main>
  </div>
</template>
