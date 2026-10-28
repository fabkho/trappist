<script setup lang="ts">
import { buddyRead as copy } from '~/copy/buddyRead'
import type { BuddyReadSummary } from '~/data/buddyReads'

// The pill under the group chat's top bar (docs/plans/groups.md, „The pill in the group chat“, mock g10): a glass pill „Buddy-Read ·
// Effi Briest · bis Kapitel 6 · 4 neu“; with several active reads „3 Buddy-Reads · 4 neu“, which opens a sheet that lists them. Props
// only: it carries the title, her chapter and a number, never a word of a comment (the veil is drawn for the group chat's
// own members, but the pill is read over everybody's shoulder). A tap opens the read (`open` with its id).
const props = defineProps<{ reads: readonly BuddyReadSummary[] }>()
const emit = defineEmits<{ open: [id: string] }>()

const listOpen = ref(false)
const unread = computed(() => props.reads.reduce((sum, r) => sum + r.unread, 0))
const single = computed(() => (props.reads.length === 1 ? props.reads[0]! : null))
const text = computed(() => (single.value ? copy.pill.one(single.value.book.title, single.value.readThroughTitle, single.value.unread) : copy.pill.many(props.reads.length, unread.value)))

function press() {
  if (single.value) emit('open', single.value.id)
  else listOpen.value = true
}
function openRead(id: string) {
  listOpen.value = false
  emit('open', id)
}
</script>

<template>
  <div v-if="reads.length" class="flex justify-center">
    <button
      type="button"
      class="pill glass edge"
      :aria-haspopup="single ? undefined : 'dialog'"
      data-testid="buddy.pill"
      :data-count="reads.length"
      :data-unread="unread"
      @click="press"
    >
      <UiIcon name="read" :size="16" class="shrink-0" />
      <span class="truncate" data-testid="buddy.pillText">{{ text }}</span>
    </button>

    <UiSheet v-model:open="listOpen" :title="copy.pill.sheetTitle" testid="buddy.pillSheet" :cancel="false" :action="copy.pill.close" @action="listOpen = false">
      <UiRowGroup class="mb-lg">
        <UiRow
          v-for="read in reads"
          :key="read.id"
          as="button"
          chevron
          :label="read.book.title"
          data-testid="buddy.pillRow"
          :data-read-id="read.id"
          @click="openRead(read.id)"
        >
          <template #lead><UiCover size="sm" :title="read.book.title" :authors="read.book.author ? [read.book.author] : []" :src="read.book.cover ?? undefined" decorative /></template>
          <span class="text-caption text-ink-muted">{{ [read.readThroughTitle ? copy.pill.through(read.readThroughTitle) : copy.pill.notStarted, read.unread > 0 ? copy.news(read.unread) : null].filter(Boolean).join(' · ') }}</span>
        </UiRow>
      </UiRowGroup>
    </UiSheet>
  </div>
</template>

<style scoped>
.pill {
  display: inline-flex;
  min-height: var(--size-touch);
  max-width: 100%;
  align-items: center;
  gap: var(--spacing-xs);
  padding: 0 var(--spacing-md);
  border: 0;
  border-radius: var(--radius-pill);
  background-color: var(--color-glass);
  box-shadow: var(--shadow-button);
  color: var(--color-ink);
  font-size: var(--text-caption);
  line-height: 1;
}
.pill:active {
  transform: scale(0.98);
}
.pill:focus-visible {
  outline: var(--stroke-focus) solid var(--color-accent);
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .pill:active {
    transform: none;
  }
}
</style>
