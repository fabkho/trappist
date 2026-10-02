<script setup lang="ts">
import '~/components/proto-connect/-connect.css'
import { OPTIONS } from '~/components/proto-connect/-options'
import { PROTO_SETTINGS } from '~/components/proto-connect/-proto'
import ProtoPhone from '~/components/proto-connect/ProtoPhone.vue'

// Dev-only (`nuxt dev`; `nuxt.config.ts` drops `/prototype*` from the build):
// five ideas for the profile sheet's connect button, each in a phone with the
// sheet at `medium` over the map. Tap "Verbinden" in a phone; "Sie nimmt an"
// under it plays her side. Static, no database, no session.
definePageMeta({ layout: false })
useHead({ title: 'Prototyp · Verbinden' })

const calm = ref(false)
const speed = ref(1)
const fail = ref(false)
const compare = ref(false)

onMounted(() => {
  calm.value = window.matchMedia('(prefers-reduced-motion: reduce)').matches
})

provide(PROTO_SETTINGS, { calm, speed, fail })

type Phone = InstanceType<typeof ProtoPhone>
const phones = ref<Phone[]>([])

function tapAll() {
  for (const phone of phones.value) phone?.play()
}
function acceptAll() {
  for (const phone of phones.value) phone?.accept()
}
function resetAll() {
  for (const phone of phones.value) phone?.reset()
}

// Vergleich: the space bar taps every phone at once, "a" is her yes, "r" resets.
function onKey(event: KeyboardEvent) {
  const target = event.target as HTMLElement | null
  if (target?.closest('input, button, select, textarea')) return
  if (event.key === ' ') {
    event.preventDefault()
    tapAll()
  } else if (event.key === 'a') acceptAll()
  else if (event.key === 'r') resetAll()
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="min-h-dvh bg-surface-low text-ink" :style="{ '--k': String(1 / speed) }">
    <header class="sticky top-0 z-50 border-b-(length:--stroke-hairline) border-outline bg-surface/95 backdrop-blur">
      <div class="mx-auto flex max-w-[1500px] flex-wrap items-center gap-x-lg gap-y-sm px-xl py-md">
        <div class="mr-auto">
          <p class="text-overline font-semibold tracking-overline text-accent uppercase">Prototyp · nur in nuxt dev</p>
          <h1 class="font-serif text-title font-medium italic">Fünf Mal „Verbinden“</h1>
        </div>

        <label class="flex items-center gap-sm text-label">
          <input v-model="calm" type="checkbox" class="size-(--size-checkbox) accent-accent" data-testid="protoConnect.calm" />
          Reduzierte Bewegung
        </label>

        <label class="flex items-center gap-sm text-label">
          Tempo
          <input
            v-model.number="speed"
            type="range"
            min="0.5"
            max="2"
            step="0.25"
            class="w-32 accent-accent"
            data-testid="protoConnect.speed"
          />
          <span class="w-10 text-ink-muted tabular-nums">{{ speed }}×</span>
        </label>

        <label class="flex items-center gap-sm text-label">
          <input v-model="fail" type="checkbox" class="size-(--size-checkbox) accent-accent" data-testid="protoConnect.fail" />
          Fehler (Limit erreicht)
        </label>

        <label class="flex items-center gap-sm text-label">
          <input v-model="compare" type="checkbox" class="size-(--size-checkbox) accent-accent" data-testid="protoConnect.compare" />
          Vergleich
        </label>

        <div class="flex items-center gap-sm">
          <button
            type="button"
            class="h-(--size-touch) rounded-pill bg-accent px-lg text-label font-medium text-on-accent"
            data-testid="protoConnect.tapAll"
            @click="tapAll"
          >
            Alle tippen
          </button>
          <button
            type="button"
            class="h-(--size-touch) rounded-pill bg-surface-high px-md text-label font-medium text-ink"
            data-testid="protoConnect.acceptAll"
            @click="acceptAll"
          >
            Alle: sie nimmt an
          </button>
          <button
            type="button"
            class="h-(--size-touch) rounded-pill px-md text-label font-medium text-accent"
            data-testid="protoConnect.resetAll"
            @click="resetAll"
          >
            Alle zurücksetzen
          </button>
        </div>
      </div>
    </header>

    <main class="mx-auto max-w-[1500px] px-xl py-xl">
      <p v-if="compare" class="mb-lg text-caption text-ink-muted">
        Vergleich: „Alle tippen“ oder die Leertaste spielt denselben Tipp in allen fünf Telefonen, „a“ ist ihr Ja, „r“
        setzt zurück.
      </p>
      <div
        class="grid justify-center"
        :class="compare ? 'grid-cols-[repeat(auto-fill,210px)] gap-lg' : 'grid-cols-[repeat(auto-fill,413px)] gap-x-xl gap-y-xxl'"
      >
        <section
          v-for="(option, index) in OPTIONS"
          :key="option.id"
          class="flex flex-col gap-md"
          :data-testid="`protoConnect.option.${option.id}`"
        >
          <div :class="compare ? 'min-h-10' : 'min-h-28'">
            <h2 class="text-label font-semibold">
              <span class="text-accent tabular-nums">{{ index + 1 }}</span> · {{ option.name }}
            </h2>
            <template v-if="!compare">
              <p class="mt-xs text-caption text-ink-muted">{{ option.idea }}</p>
              <p v-if="option.caveat" class="mt-xs text-caption text-ink-faint">{{ option.caveat }}</p>
            </template>
          </div>
          <div :style="compare ? { zoom: 0.5 } : undefined">
            <ProtoPhone ref="phones" :option="option" />
          </div>
          <div v-if="!compare" class="flex gap-sm">
            <button
              type="button"
              class="h-(--size-touch) rounded-pill bg-surface-high px-md text-label font-medium text-ink disabled:text-ink-faint"
              :disabled="!phones[index]?.canAccept"
              :data-testid="`protoConnect.accept.${option.id}`"
              @click="phones[index]?.accept()"
            >
              Sie nimmt an
            </button>
            <button
              type="button"
              class="h-(--size-touch) rounded-pill px-md text-label font-medium text-accent"
              :data-testid="`protoConnect.reset.${option.id}`"
              @click="phones[index]?.reset()"
            >
              Zurücksetzen
            </button>
          </div>
        </section>
      </div>
    </main>
  </div>
</template>
