<script setup lang="ts">
import { map as copy } from '~/copy/map'
import type { Weekend } from '~/data/profile'

/**
 * The weekend filter (#13, docs/DESIGN.md §8): "Alle" and every active weekend
 * as chips in one row that scrolls sideways. One is always selected. The chips
 * float over the map, each on its own ground with the chrome shadow; the row
 * runs from edge to edge, so a chip scrolls all the way out, and only the chips
 * take touches: between them the map is under the finger.
 */
const props = defineProps<{ weekends: Weekend[]; selected: string | null }>()
const emit = defineEmits<{ select: [id: string | null] }>()

const row = ref<HTMLElement | null>(null)

/** A selection that came back from earlier may sit off-screen: bring it into view. */
function reveal(smooth: boolean) {
  const chip = row.value?.querySelector<HTMLElement>('[aria-pressed="true"]')
  chip?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'nearest', inline: 'center' })
}

onMounted(() => reveal(false))
watch(
  () => props.weekends.length,
  () => nextTick(() => reveal(false)),
)

function choose(id: string | null) {
  emit('select', id)
  nextTick(() => reveal(!window.matchMedia('(prefers-reduced-motion: reduce)').matches))
}
</script>

<template>
  <div
    ref="row"
    role="group"
    :aria-label="copy.filter.label"
    class="filter-row flex gap-sm overflow-x-auto px-screen pt-sm pb-lg"
  >
    <button
      type="button"
      class="pointer-events-auto shrink-0 rounded-pill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      :aria-pressed="selected === null"
      data-testid="karte.filterAll"
      @click="choose(null)"
    >
      <AppChip :selected="selected === null" floating>{{ copy.filter.all }}</AppChip>
    </button>
    <button
      v-for="weekend in weekends"
      :key="weekend.id"
      type="button"
      class="pointer-events-auto shrink-0 rounded-pill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      :aria-pressed="selected === weekend.id"
      :data-weekend-id="weekend.id"
      data-testid="karte.filter"
      @click="choose(weekend.id)"
    >
      <AppChip :selected="selected === weekend.id" floating>{{ weekend.title }}</AppChip>
    </button>
  </div>
</template>

<style scoped>
.filter-row {
  scrollbar-width: none;
}
.filter-row::-webkit-scrollbar {
  display: none;
}
</style>
