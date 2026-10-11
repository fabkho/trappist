<script setup lang="ts">
// Design round r4 (throwaway): one editable shelf on „Profil bearbeiten“ — the same horizontal
// cover row the profile shows, each cover with a small ✕ to take it off, a dashed „+“ place at the
// end while there is room (it opens the book search), and how many of how many in mono at the
// heading. Books and screens (posters) alike.
import type { MockBook } from '~/mock/data'

const props = withDefaults(
  defineProps<{
    label: string
    hint?: string
    books: MockBook[]
    min: number
    max: number
    kind?: 'book' | 'screen'
    /** No ✕ and no „+“: the read-only look of a closed block (variant B). */
    readonly?: boolean
    faded?: boolean
    /** `field`: the label of a form field (footnote) instead of the profile's eyebrow. */
    labelLook?: 'eyebrow' | 'field'
  }>(),
  { hint: undefined, kind: 'book', readonly: false, faded: false, labelLook: 'eyebrow' },
)
const emit = defineEmits<{ remove: [index: number]; add: [] }>()
const room = computed(() => !props.readonly && props.books.length < props.max)
const atMin = computed(() => props.books.length <= props.min)
</script>

<template>
  <section class="flex flex-col">
    <div class="flex h-(--size-touch) items-center justify-between gap-md">
      <h3 :class="labelLook === 'field' ? 'text-footnote text-ink-faint' : 'eyebrow'">{{ label }}</h3>
      <span v-if="!readonly" class="figures text-meta text-ink-faint">{{ books.length }} / {{ max }}</span>
    </div>
    <p v-if="hint" class="text-caption text-ink-faint">{{ hint }}</p>
    <div class="scrollbar-none -mx-screen flex gap-ms overflow-x-auto px-screen pt-sm pb-xs">
      <div v-for="(book, index) in books" :key="book.title" class="relative flex w-(--size-cover-lg) shrink-0 flex-col gap-sm">
        <UiCover
          :title="book.title"
          :authors="book.author ? [book.author] : []"
          :src="book.cover"
          :kind="kind"
          size="lg"
          decorative
          class="overflow-hidden" :class="faded && 'faded'"
        />
        <span class="book-title line-clamp-2 text-caption text-ink">{{ book.title }}</span>
        <button
          v-if="!readonly"
          type="button"
          class="remove absolute top-0 right-0 flex size-(--size-touch) items-start justify-end"
          :aria-label="`${book.title} entfernen`"
          :disabled="atMin"
          @click="emit('remove', index)"
        >
          <span class="mt-xs mr-xs flex size-(--size-avatar) items-center justify-center rounded-pill glass shadow-float text-ink">
            <UiIcon name="close" :size="14" bold />
          </span>
        </button>
      </div>
      <button
        v-if="room"
        type="button"
        class="add-place flex aspect-2/3 w-(--size-cover-lg) shrink-0 self-start items-center justify-center rounded-cover border border-dashed border-hairline-strong text-ink-faint"
        :aria-label="`${label}: hinzufügen`"
        @click="emit('add')"
      >
        <UiIcon name="plus" :size="20" />
      </button>
    </div>
  </section>
</template>

<style scoped>
.faded {
  filter: grayscale(0.55);
  opacity: 0.85;
}
.remove:disabled {
  opacity: 0.35;
}
</style>
