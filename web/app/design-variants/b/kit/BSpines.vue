<script setup lang="ts">
import BCover from './BCover.vue'

// A pile of books lying down (the SuB-Leichen): each a spine with a sliver of its cover, the
// title in Lora, the author's last name; the pile a little uneven, as piles are.
defineProps<{ books: { title: string; author: string | null }[] }>()

const lastName = (author: string | null) => author?.trim().split(/\s+/).pop() ?? ''
const widths = ['82%', '94%', '76%', '88%', '70%']
const offsets = ['0px', 'var(--spacing-md)', 'var(--spacing-xs)', 'var(--spacing-rule)', '0px']
</script>

<template>
  <ul class="b-spines">
    <li
      v-for="(book, index) in books"
      :key="book.title"
      class="b-spine"
      :style="{ width: widths[index % widths.length], marginLeft: offsets[index % offsets.length] }"
    >
      <BCover :title="book.title" :author="book.author" size="xs" class="b-spine__cover" />
      <span class="b-spine__title">{{ book.title }}</span>
      <span v-if="book.author" class="b-spine__author">{{ lastName(book.author) }}</span>
    </li>
  </ul>
</template>

<style scoped>
.b-spines {
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.b-spine {
  display: flex;
  align-items: center;
  gap: var(--spacing-rule);
  max-width: 100%;
  height: 34px;
  padding: 0 var(--spacing-md) 0 var(--spacing-xs);
  border-radius: 3px;
  background: var(--color-surface-lowest);
  border: var(--stroke-hairline) solid color-mix(in oklab, var(--color-outline) 55%, transparent);
  box-shadow: 0 2px 4px color-mix(in srgb, var(--color-ink) 10%, transparent);
}
.b-spine__cover {
  width: 18px !important;
  box-shadow: none;
}
.b-spine__title {
  min-width: 0;
  flex: 1;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-family: var(--font-serif);
  font-style: italic;
  font-weight: 500;
  font-size: var(--text-label);
  color: var(--color-ink);
}
.b-spine__author {
  flex-shrink: 0;
  font-size: var(--text-caption);
  color: var(--color-ink-muted);
}
</style>
