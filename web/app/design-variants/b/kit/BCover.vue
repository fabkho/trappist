<script setup lang="ts">
import { computed } from 'vue'
import { clothOf, useCover } from './covers'

// A book as its cover (design language B: "books are covers"). The real cover once it is found;
// until then, and for a book nobody knows, a cloth in one of the avatar tints with the title
// set in Lora, so the shelf never has a hole. 2:3, a spine shadow and a soft drop.
const props = withDefaults(
  defineProps<{ title: string; author?: string | null; size?: 'xs' | 'sm' | 'md' | 'lg'; kind?: 'book' | 'screen' }>(),
  { author: null, size: 'lg', kind: 'book' },
)

const url = useCover(
  () => ({ title: props.title, author: props.author }),
  () => props.kind,
)
const cloth = computed(() => clothOf(props.title))
const lettered = computed(() => props.size === 'md' || props.size === 'lg')
</script>

<template>
  <span class="b-cover" :class="`b-cover--${size}`" :style="{ background: cloth }" role="img" :aria-label="author ? `${title}, ${author}` : title">
    <span v-if="!url && lettered" class="b-cover__title" aria-hidden="true">{{ title }}</span>
    <img v-if="url" :src="url" alt="" class="b-cover__img" loading="lazy" />
  </span>
</template>

<style scoped>
.b-cover {
  position: relative;
  display: inline-flex;
  flex-shrink: 0;
  overflow: hidden;
  aspect-ratio: 2 / 3;
  border-radius: 2px 4px 4px 2px;
  box-shadow:
    inset 3px 0 0 rgb(0 0 0 / 0.07),
    0 1px 2px rgb(0 0 0 / 0.16),
    0 6px 14px color-mix(in srgb, var(--color-ink) 16%, transparent);
}
.b-cover--xs { width: 22px; }
.b-cover--sm { width: 40px; }
.b-cover--md { width: 72px; }
.b-cover--lg { width: 96px; }
.b-cover__img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.b-cover__title {
  padding: var(--spacing-sm);
  font-family: var(--font-serif);
  font-style: italic;
  font-weight: 500;
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  color: var(--color-ink);
  overflow-wrap: anywhere;
}
.b-cover--md .b-cover__title {
  font-size: 0.6875rem;
  line-height: 0.875rem;
}
</style>
