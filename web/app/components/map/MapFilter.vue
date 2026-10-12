<script setup lang="ts">
import { map as copy } from '~/copy/map'
import { volumeLabel } from '~/copy/volumes'
import type { Weekend } from '~/data/profile'

/**
 * The weekend filter (#13, docs/DESIGN.md §8): "Alle" and every active weekend
 * as chips in one row that scrolls sideways. One is always selected. The chips
 * float over the map as Libellus' floating chrome does: glass pills with a
 * hairline edge, the chosen one tinted with the strong fill and set in ink.
 * No shadow, no veil, no gradient under the row: the row scrolls sideways, so
 * it clips whatever is painted outside it (a chip's shadow ended in a straight
 * edge under the row, read as a band); only the chips themselves are on the map. The row runs from edge to edge, so a chip scrolls all
 * the way out, and only the chips take touches: between them the map is under
 * the finger.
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
    class="filter-row flex gap-sm overflow-x-auto px-screen pt-sm pb-sm"
  >
    <button
      type="button"
      class="pointer-events-auto shrink-0 rounded-pill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      :aria-pressed="selected === null"
      data-testid="karte.filterAll"
      @click="choose(null)"
    >
      <span class="chip glass edge" :class="selected === null && 'chosen'">{{ copy.filter.all }}</span>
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
      <span class="chip glass edge" :class="selected === weekend.id && 'chosen'">{{ volumeLabel(weekend.volume) }}</span>
    </button>
  </div>
</template>

<style scoped>
/* A glass pill a touch high; the chosen one carries the strong fill over its glass (a second
   layer, since the glass is the chip's own background colour) and the ink. */
.chip {
  display: inline-flex;
  height: var(--size-touch);
  align-items: center;
  padding-inline: var(--spacing-md);
  border-radius: var(--radius-pill);
  font-size: var(--text-subhead);
  line-height: var(--text-subhead--line-height);
  letter-spacing: var(--text-subhead--letter-spacing);
  color: var(--color-ink-muted);
  white-space: nowrap;
  transition: color var(--duration-quick) var(--ease-standard);
}
.chip.chosen {
  background-image: linear-gradient(var(--color-fill-strong), var(--color-fill-strong));
  color: var(--color-ink);
}
.filter-row {
  scrollbar-width: none;
}
.filter-row::-webkit-scrollbar {
  display: none;
}
</style>
