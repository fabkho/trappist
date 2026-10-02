<script setup lang="ts">
import '~/components/proto-weiter/-weiter.css'
import ProtoPhone from '~/components/proto-weiter/ProtoPhone.vue'
import { PROTO_SETTINGS } from '~/components/proto-weiter/-proto'
import { VARIANTS } from '~/components/proto-weiter/-variants'

/**
 * Dev-only design prototype: ten ideas for the wizard's "Weiter" button, each
 * live in a phone, and a bar to play them calm, slow, failing or all at once.
 * Static: no request leaves this page. Removed from the build in nuxt.config.ts.
 */
definePageMeta({ layout: false })
useHead({ title: 'Weiter · Prototyp' })

const calm = ref(
  import.meta.client && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
)
const speed = ref(1)
const slow = ref(false)
const fail = ref(false)
const compare = ref(false)
provide(PROTO_SETTINGS, { calm, speed, slow, fail })

const phones = ref<InstanceType<typeof ProtoPhone>[]>([])

function playAll() {
  for (const phone of phones.value) phone.play()
}
function backAll() {
  for (const phone of phones.value) phone.back()
}
function resetAll() {
  for (const phone of phones.value) phone.reset()
}

// Space plays the same tap in every phone (Vergleich), wherever the focus is
// not on a control of its own.
function onKey(event: KeyboardEvent) {
  if (event.code !== 'Space' || !compare.value) return
  const target = event.target as HTMLElement | null
  if (target?.closest('button, input, label')) return
  event.preventDefault()
  playAll()
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="min-h-dvh bg-surface-low text-ink" :style="{ '--k': String(1 / speed) }">
    <header
      class="sticky top-0 z-50 border-b-(length:--stroke-hairline) border-outline bg-surface/95 backdrop-blur"
    >
      <div class="mx-auto flex max-w-[1500px] flex-wrap items-center gap-x-lg gap-y-sm px-xl py-md">
        <div class="mr-auto">
          <p class="text-overline font-semibold tracking-overline text-accent uppercase">
            Prototyp · nur in nuxt dev
          </p>
          <h1 class="font-serif text-title font-medium italic">Zehn Mal „Weiter“</h1>
        </div>

        <label class="flex items-center gap-sm text-label">
          <input
            v-model="calm"
            type="checkbox"
            class="size-(--size-checkbox) accent-accent"
            data-testid="protoWeiter.calm"
          />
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
            data-testid="protoWeiter.speed"
          />
          <span class="w-10 text-ink-muted tabular-nums">{{ speed }}×</span>
        </label>

        <label class="flex items-center gap-sm text-label">
          <input
            v-model="slow"
            type="checkbox"
            class="size-(--size-checkbox) accent-accent"
            data-testid="protoWeiter.slow"
          />
          Langsam speichern (2 s)
        </label>

        <label class="flex items-center gap-sm text-label">
          <input
            v-model="fail"
            type="checkbox"
            class="size-(--size-checkbox) accent-accent"
            data-testid="protoWeiter.fail"
          />
          Speichern schlägt fehl
        </label>

        <label class="flex items-center gap-sm text-label">
          <input
            v-model="compare"
            type="checkbox"
            class="size-(--size-checkbox) accent-accent"
            data-testid="protoWeiter.compare"
          />
          Vergleich
        </label>

        <div class="flex items-center gap-sm">
          <button
            type="button"
            class="h-(--size-touch) rounded-pill bg-accent px-lg text-label font-medium text-on-accent"
            data-testid="protoWeiter.playAll"
            @click="playAll"
          >
            Alle tippen
          </button>
          <button
            type="button"
            class="h-(--size-touch) rounded-pill bg-surface-high px-md text-label font-medium text-ink"
            data-testid="protoWeiter.backAll"
            @click="backAll"
          >
            Alle zurück
          </button>
          <button
            type="button"
            class="h-(--size-touch) rounded-pill px-md text-label font-medium text-accent"
            data-testid="protoWeiter.resetAll"
            @click="resetAll"
          >
            Von vorn
          </button>
        </div>
      </div>
    </header>

    <main class="mx-auto max-w-[1500px] px-xl py-xl">
      <p v-if="compare" class="mb-lg text-caption text-ink-muted">
        Vergleich: „Alle tippen“ oder die Leertaste spielt denselben Tipp in allen zehn Telefonen.
      </p>
      <div
        class="grid justify-center"
        :class="compare ? 'grid-cols-[repeat(auto-fill,210px)] gap-lg' : 'grid-cols-[repeat(auto-fill,413px)] gap-x-xl gap-y-xxl'"
      >
        <section
          v-for="(variant, index) in VARIANTS"
          :key="variant.id"
          class="flex flex-col gap-md"
          :data-testid="`protoWeiter.option.${variant.id}`"
        >
          <div :class="compare ? 'min-h-10' : 'min-h-20'">
            <h2 class="text-label font-semibold">
              <span class="text-accent tabular-nums">{{ index + 1 }}</span> · {{ variant.name }}
            </h2>
            <p v-if="!compare" class="mt-xs text-caption text-ink-muted">{{ variant.idea }}</p>
          </div>
          <div :style="compare ? { zoom: 0.5 } : undefined">
            <ProtoPhone ref="phones" :variant="variant" />
          </div>
          <div v-if="!compare" class="flex gap-sm">
            <button
              type="button"
              class="h-(--size-touch) rounded-pill bg-surface-high px-md text-label font-medium text-ink"
              @click="phones[index]?.back()"
            >
              Zurück
            </button>
            <button
              type="button"
              class="h-(--size-touch) rounded-pill px-md text-label font-medium text-accent"
              @click="phones[index]?.reset()"
            >
              Von vorn
            </button>
          </div>
        </section>
      </div>
    </main>
  </div>
</template>
