<script setup lang="ts">
import '~/components/proto/fonts'
import Frame from '~/components/proto-c/kit/Frame.vue'
import anmeldung from '~/components/proto-c/screens/anmeldung'
import assistent from '~/components/proto-c/screens/assistent'
import inbox from '~/components/proto-c/screens/inbox'
import karte from '~/components/proto-c/screens/karte'
import profil from '~/components/proto-c/screens/profil'
import { variantByKey, variants } from '~/components/proto-c/variants'

/**
 * Runde 2 — the final design playground, dev-only (the route is stripped from
 * the production build in `nuxt.config.ts`).
 *
 * The page owns nothing but the chrome: it imports the five group registries and
 * renders whatever they hold, in order, so each group can be written in its own
 * folder without anyone editing a shared file.
 *
 * Variant, view and compared screen live in the query, so a combination is
 * shareable and survives a reload: `/prototype-c?v=v2&view=vergleich&screen=anmeldung.anmelden`.
 */
useHead({ title: 'Trappist — Runde 2' })

const groups = [anmeldung, assistent, karte, inbox, profil]

const route = useRoute()
const router = useRouter()

const flat = computed(() =>
  groups.flatMap((group) =>
    group.screens.map((screen) => ({ ...screen, id: `${group.key}.${screen.key}`, groupTitle: group.title })),
  ),
)

const variant = computed(() => variantByKey(route.query.v))
const view = computed(() => (route.query.view === 'vergleich' ? 'vergleich' : 'alle'))
const compared = computed(() => flat.value.find((entry) => entry.id === route.query.screen) ?? flat.value[0])

function set(param: string, value: string) {
  router.replace({ query: { ...route.query, [param]: value } })
}
</script>

<template>
  <div class="min-h-dvh bg-neutral-200 font-sans">
    <header class="sticky top-0 z-40 border-b border-neutral-300 bg-white/95 backdrop-blur">
      <div class="flex flex-wrap items-center gap-x-8 gap-y-3 px-6 py-3">
        <div class="mr-2">
          <p class="text-[10px] font-semibold tracking-[1.4px] text-neutral-400 uppercase">Trappist</p>
          <p class="text-[15px] font-semibold text-neutral-900">Runde 2</p>
        </div>

        <div class="flex items-center gap-3">
          <span class="text-[10px] font-semibold tracking-[1.2px] text-neutral-400 uppercase">Variante</span>
          <div class="flex rounded-full bg-neutral-100 p-[3px]">
            <button
              v-for="(entry, index) in variants"
              :key="entry.key"
              type="button"
              class="rounded-full px-3 py-[6px] text-[13px] font-medium whitespace-nowrap"
              :class="
                entry.key === variant.key ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-500'
              "
              @click="set('v', entry.key)"
            >
              V{{ index + 1 }} {{ entry.label }}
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
              @click="set('view', option.key)"
            >
              {{ option.label }}
            </button>
          </div>
        </div>

        <label v-if="view === 'vergleich' && compared" class="flex items-center gap-3">
          <span class="text-[10px] font-semibold tracking-[1.2px] text-neutral-400 uppercase">Screen</span>
          <select
            class="rounded-full border border-neutral-300 bg-white px-3 py-[6px] text-[13px] text-neutral-800"
            :value="compared.id"
            @change="set('screen', ($event.target as HTMLSelectElement).value)"
          >
            <option v-for="entry in flat" :key="entry.id" :value="entry.id">
              {{ entry.groupTitle }} · {{ entry.title }} — {{ entry.state }}
            </option>
          </select>
        </label>

        <nav v-if="view === 'alle'" class="ml-auto flex items-center gap-2">
          <a
            v-for="group in groups"
            :key="group.key"
            :href="`#${group.key}`"
            class="rounded-full px-[10px] py-[5px] text-[12px] font-medium"
            :class="group.screens.length ? 'bg-neutral-100 text-neutral-700' : 'text-neutral-400'"
            >{{ group.title }}<span v-if="group.screens.length" class="ml-1 tabular-nums text-neutral-400">{{
              group.screens.length
            }}</span></a
          >
        </nav>
      </div>

      <p class="px-6 pb-3 text-[12px] text-neutral-500">{{ variant.note }}</p>
    </header>

    <!-- Alle Screens der gewählten Variante, nach Gruppen. -->
    <main v-if="view === 'alle'" class="px-6 pb-16">
      <section v-for="group in groups" :key="group.key" :id="group.key" class="scroll-mt-[120px] pt-9">
        <div class="mb-4 flex items-baseline gap-3">
          <h2 class="text-[17px] font-semibold text-neutral-900">{{ group.title }}</h2>
          <span class="text-[12px] tabular-nums text-neutral-500"
            >{{ group.screens.length }} {{ group.screens.length === 1 ? 'Schirm' : 'Schirme' }}</span
          >
        </div>

        <p v-if="!group.screens.length" class="text-[13px] text-neutral-400">
          Noch nichts gebaut.
        </p>

        <div v-else class="flex flex-wrap items-start gap-7">
          <Frame
            v-for="screen in group.screens"
            :key="screen.key"
            :variant="variant"
            :label="screen.title"
            :caption="screen.state"
          >
            <component :is="screen.component" />
          </Frame>
        </div>
      </section>
    </main>

    <!-- Ein Schirm, dreimal nebeneinander. -->
    <main v-else class="px-6 pt-9 pb-16">
      <template v-if="compared">
        <div class="mb-4 flex items-baseline gap-3">
          <h2 class="text-[17px] font-semibold text-neutral-900">
            {{ compared.groupTitle }} · {{ compared.title }}
          </h2>
          <span class="text-[12px] text-neutral-500">{{ compared.state }}</span>
        </div>

        <!-- Vier Rahmen nebeneinander; passt die Reihe nicht, scrollt sie. -->
        <div class="-mx-6 overflow-x-auto px-6 pb-2">
          <div class="flex w-max items-start gap-7">
            <Frame
              v-for="(entry, index) in variants"
              :key="entry.key"
              :variant="entry"
              :label="`V${index + 1} ${entry.label}`"
            >
              <component :is="compared.component" />
            </Frame>
          </div>
        </div>
      </template>

      <p v-else class="text-[13px] text-neutral-400">Noch kein Schirm gebaut.</p>
    </main>
  </div>
</template>
