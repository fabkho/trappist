<script setup lang="ts">
import BCover from './BCover.vue'
import BShelf from './BShelf.vue'

// Books (or series and films) standing on a board: each its cover, the title in Lora under it,
// the author. The profile's Top 3, SuB-Leichen and Serien & Filme all look like this (owner:
// "the same layout for my SuB-Leichen and for the movies"). The slot comes after the last one
// (the empty "+" place on her own profile).
withDefaults(defineProps<{ items: { title: string; author?: string | null }[]; kind?: 'book' | 'screen' }>(), {
  kind: 'book',
})
</script>

<template>
  <BShelf board>
    <figure v-for="item in items" :key="item.title" class="b-book">
      <BCover :title="item.title" :author="item.author ?? null" :kind="kind" size="lg" />
      <figcaption class="b-book__title">{{ item.title }}</figcaption>
      <figcaption v-if="item.author" class="b-book__author">{{ item.author }}</figcaption>
    </figure>
    <slot />
  </BShelf>
</template>

<style scoped>
.b-book {
  width: 96px;
  margin: 0;
  flex-shrink: 0;
  align-self: flex-start;
}
.b-book__title {
  margin-top: var(--spacing-sm);
  font-family: var(--font-serif);
  font-style: italic;
  font-weight: 500;
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  color: var(--color-ink);
  overflow-wrap: anywhere;
}
.b-book__author {
  font-size: 0.75rem;
  line-height: 1rem;
  color: var(--color-ink-muted);
}
</style>
