<script setup lang="ts">
import Frame from '~/components/proto-orga/kit/Frame.vue'
import { FLAT, GROUPS } from '~/components/proto-orga/-registry'
import { provideTab, TAB_NAMES, VARIANTS, type VariantKey } from '~/components/proto-orga/-variant'

/**
 * M5 design round, dev-only (the route is stripped from the production build in
 * `nuxt.config.ts`): the admin area ("Orga", the fourth tab) in three variants,
 * every screen, static, no database.
 *
 * Variant, view, compared screen and tab name live in the query, so a
 * combination is shareable and survives a reload:
 * `/prototype/orga?v=B&view=vergleich&screen=mitglieder.detail&tab=Kreis`.
 */
useHead({ title: 'Trappist — Orga, drei Varianten' })

const route = useRoute()
const router = useRouter()

const variant = computed<VariantKey>(() => {
  const q = String(route.query.v ?? 'A').toUpperCase()
  return q === 'B' || q === 'C' ? q : 'A'
})
const view = computed(() => (route.query.view === 'vergleich' ? 'vergleich' : 'alle'))
const compared = computed(() => FLAT.find((entry) => entry.id === route.query.screen) ?? FLAT[0]!)
const tabName = computed(() => {
  const q = String(route.query.tab ?? '')
  return (TAB_NAMES as readonly string[]).includes(q) ? q : TAB_NAMES[0]
})
provideTab(computed(() => ({ label: tabName.value })))

const current = computed(() => VARIANTS.find((x) => x.key === variant.value)!)

function set(param: string, value: string) {
  router.replace({ query: { ...route.query, [param]: value } })
}
</script>

<template>
  <div class="min-h-dvh bg-neutral-200 font-sans">
    <header class="sticky top-0 z-[60] border-b border-neutral-300 bg-white/95 backdrop-blur">
      <div class="flex flex-wrap items-center gap-x-8 gap-y-3 px-6 py-3">
        <div class="mr-2">
          <p class="text-[10px] font-semibold tracking-[1.4px] text-neutral-400 uppercase">Trappist · M5 · nur in nuxt dev</p>
          <p class="text-[15px] font-semibold text-neutral-900">Orga — drei Varianten</p>
        </div>

        <div class="flex items-center gap-3">
          <span class="text-[10px] font-semibold tracking-[1.2px] text-neutral-400 uppercase">Variante</span>
          <div class="flex rounded-full bg-neutral-100 p-[3px]">
            <button
              v-for="entry in VARIANTS"
              :key="entry.key"
              type="button"
              class="rounded-full px-3 py-[6px] text-[13px] font-medium whitespace-nowrap"
              :class="entry.key === variant ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-500'"
              :data-testid="`protoOrga.variant.${entry.key}`"
              @click="set('v', entry.key)"
            >
              {{ entry.key }} {{ entry.name }}
            </button>
          </div>
        </div>

        <div class="flex items-center gap-3">
          <span class="text-[10px] font-semibold tracking-[1.2px] text-neutral-400 uppercase">Ansicht</span>
          <div class="flex rounded-full bg-neutral-100 p-[3px]">
            <button
              v-for="option in [
                { key: 'alle', label: 'Alle Screens' },
                { key: 'vergleich', label: 'Vergleich' },
              ]"
              :key="option.key"
              type="button"
              class="rounded-full px-3 py-[6px] text-[13px] font-medium whitespace-nowrap"
              :class="option.key === view ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-500'"
              :data-testid="`protoOrga.view.${option.key}`"
              @click="set('view', option.key)"
            >
              {{ option.label }}
            </button>
          </div>
        </div>

        <label v-if="view === 'vergleich'" class="flex items-center gap-3">
          <span class="text-[10px] font-semibold tracking-[1.2px] text-neutral-400 uppercase">Screen</span>
          <select
            class="rounded-full border border-neutral-300 bg-white px-3 py-[6px] text-[13px] text-neutral-800"
            :value="compared.id"
            data-testid="protoOrga.screen"
            @change="set('screen', ($event.target as HTMLSelectElement).value)"
          >
            <option v-for="entry in FLAT" :key="entry.id" :value="entry.id">
              {{ entry.groupTitle }} · {{ entry.title }}{{ entry.state ? ` — ${entry.state}` : '' }}
            </option>
          </select>
        </label>

        <div class="flex items-center gap-3">
          <span class="text-[10px] font-semibold tracking-[1.2px] text-neutral-400 uppercase">Tab-Name</span>
          <div class="flex rounded-full bg-neutral-100 p-[3px]">
            <button
              v-for="name in TAB_NAMES"
              :key="name"
              type="button"
              class="rounded-full px-3 py-[6px] text-[13px] font-medium whitespace-nowrap"
              :class="name === tabName ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-500'"
              @click="set('tab', name)"
            >
              {{ name }}
            </button>
          </div>
        </div>

        <nav v-if="view === 'alle'" class="ml-auto flex flex-wrap items-center gap-2">
          <a
            v-for="group in GROUPS"
            :key="group.key"
            :href="`#${group.key}`"
            class="rounded-full bg-neutral-100 px-[10px] py-[5px] text-[12px] font-medium text-neutral-700"
            >{{ group.title }}<span class="ml-1 text-neutral-400 tabular-nums">{{ group.screens.length }}</span></a
          >
        </nav>
      </div>

      <p v-if="view === 'alle'" class="px-6 pb-3 text-[12px] text-neutral-500">
        <span class="font-semibold text-neutral-700">{{ current.key }} {{ current.name }}:</span> {{ current.idea }}
      </p>
    </header>

    <!-- Alle Screens der gewählten Variante, nach Bereichen. -->
    <main v-if="view === 'alle'" class="px-6 pb-16">
      <section v-for="group in GROUPS" :id="group.key" :key="group.key" class="scroll-mt-[140px] pt-9">
        <div class="mb-4 flex items-baseline gap-3">
          <h2 class="text-[17px] font-semibold text-neutral-900">{{ group.title }}</h2>
          <span class="text-[12px] text-neutral-500 tabular-nums">{{ group.screens.length }} {{ group.screens.length === 1 ? 'Screen' : 'Screens' }}</span>
          <span v-if="group.note" class="text-[12px] text-neutral-500">· {{ group.note }}</span>
        </div>
        <div class="flex flex-wrap items-start gap-7">
          <Frame
            v-for="screen in group.screens"
            :key="`${variant}.${screen.key}`"
            :variant="variant"
            :device="screen.device"
            :label="screen.title"
            :caption="screen.state"
            :data-testid="`protoOrga.frame.${group.key}.${screen.key}`"
          >
            <component :is="screen.component" v-bind="screen.props" />
          </Frame>
        </div>
      </section>
    </main>

    <!-- Ein Screen in A, B und C nebeneinander. -->
    <main v-else class="px-6 pt-9 pb-16">
      <div class="mb-4 flex items-baseline gap-3">
        <h2 class="text-[17px] font-semibold text-neutral-900">{{ compared.groupTitle }} · {{ compared.title }}</h2>
        <span v-if="compared.state" class="text-[12px] text-neutral-500">{{ compared.state }}</span>
      </div>
      <div class="-mx-6 overflow-x-auto px-6 pb-2">
        <div class="flex w-max items-start gap-7" :class="compared.device === 'desktop' ? 'flex-col' : ''">
          <div v-for="entry in VARIANTS" :key="entry.key" class="flex flex-col gap-3" :data-testid="`protoOrga.compare.${entry.key}`">
            <div class="min-h-[84px] max-w-[413px] pl-2">
              <p class="text-[13px] font-semibold text-neutral-800">{{ entry.key }} {{ entry.name }}</p>
              <p class="text-[12px] text-neutral-500">{{ entry.idea }}</p>
            </div>
            <Frame :key="`${entry.key}.${compared.id}`" :variant="entry.key" :device="compared.device">
              <component :is="compared.component" v-bind="compared.props" />
            </Frame>
          </div>
        </div>
      </div>
    </main>
  </div>
</template>
