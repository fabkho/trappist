<script setup lang="ts">
import { map as copy } from '~/copy/map'
import { weekendLabel } from '~/copy/volumes'
import type { Weekend } from '~/data/profile'

/**
 * The weekend filter (#13, docs/DESIGN.md §8): "Alle" and every active weekend
 * as chips in one row that scrolls sideways. One is always selected. The chips
 * float over the map as Libellus' floating chrome does: glass pills with a
 * hairline edge, the chosen one tinted with the strong fill and set in ink. Her own weekends
 * (`own`) sit first in the row and carry a mark of their own: the accent tint, its ink and a small
 * accent dot, so a chip that is hers never reads as the chosen one (docs/DESIGN.md §8).
 * No shadow, no veil, no gradient under the row: the row scrolls sideways, so
 * it clips whatever is painted outside it (a chip's shadow ended in a straight
 * edge under the row, read as a band); only the chips themselves are on the map. The row runs from edge to edge, so a chip scrolls all
 * the way out. The row itself takes touches (pan-x), so a finger anywhere on it, on a chip or
 * between two, scrolls it instead of panning the map under it.
 */
const props = defineProps<{ weekends: Weekend[]; selected: string | null; own: string[] }>()
/** A weekend she was at herself: its chip carries the mark, distinct from the chosen one (§8). */
const isOwn = (id: string) => props.own.includes(id)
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
    class="filter-row pointer-events-auto scrollbar-none flex gap-sm overflow-x-auto px-screen pt-sm pb-sm"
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
      :aria-label="isOwn(weekend.id) ? copy.filter.own(weekendLabel(weekend)) : undefined"
      :data-weekend-id="weekend.id"
      :data-own="isOwn(weekend.id) || undefined"
      data-testid="karte.filter"
      @click="choose(weekend.id)"
    >
      <!-- The mark is drawn in CSS (`::before`): the chip's text stays exactly how the weekend reads,
           which the flows read with an anchored text matcher. -->
      <span class="chip glass edge" :class="[selected === weekend.id && 'chosen', isOwn(weekend.id) && 'mine']">{{ weekendLabel(weekend) }}</span>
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
/* A chip of a weekend she was at herself: the accent tint under its own ink, and a small dot of it
   (Libellus' tinted pill, Account's count) — a mark that is neither "at rest" nor "chosen". Chosen at
   once, the chip takes the chosen state of every other chip (the strong fill and the ink, a plain
   read: the fill says chosen, the dot says hers), and the tint goes: it is not a second "chosen".
   The dot is the chip's own `::before`, so nothing at all is added to its text. */
.chip.mine {
  background-image: linear-gradient(var(--color-accent-soft), var(--color-accent-soft));
  color: var(--color-accent-ink);
}
.chip.mine.chosen {
  background-image: linear-gradient(var(--color-fill-strong), var(--color-fill-strong));
  color: var(--color-ink);
}
.chip.mine::before {
  flex: none;
  width: var(--spacing-sm);
  height: var(--spacing-sm);
  margin-inline-end: var(--spacing-xs);
  border-radius: var(--radius-pill);
  background-color: var(--color-accent-ink);
  content: '';
}
.filter-row {
  /* The row is the scroller and takes the touches itself (the band above it lets them through to
     the map): a horizontal pan scrolls the row, it never reaches the map, which sits under the
     band as a sibling. Libellus' YearPills: the scroll does not chain on (no Back swipe). */
  touch-action: pan-x;
  overscroll-behavior-x: contain;
  -webkit-overflow-scrolling: touch;
}
</style>
