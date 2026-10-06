<script setup lang="ts">
// A screen's head (design language B): an eyebrow (the date on a tab, where she came from on a
// pushed screen) over the large title in Lora italic; on a pushed screen a back chevron above.
// The title is the page's h1 and keeps today's test id.
defineProps<{ title: string; eyebrow?: string | null; back?: string; backLabel?: string }>()
</script>

<template>
  <header class="b-head">
    <NuxtLink v-if="back" :to="back" :aria-label="backLabel ?? 'Zurück'" class="b-head__back" data-testid="shell.back">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="m14.5 5-7 7 7 7" />
      </svg>
    </NuxtLink>
    <p v-if="eyebrow" class="b-head__eyebrow">{{ eyebrow }}</p>
    <h1 class="b-head__title" data-testid="shell.title">{{ title }}</h1>
    <slot />
  </header>
</template>

<style scoped>
.b-head {
  padding-bottom: var(--spacing-sm);
}
.b-head__back {
  display: flex;
  width: var(--size-touch);
  height: var(--size-touch);
  margin: calc(-1 * var(--spacing-sm)) 0 0 calc(-1 * var(--spacing-rule));
  align-items: center;
  justify-content: center;
  color: var(--color-ink);
}
.b-head__back svg {
  width: 24px;
  height: 24px;
}
.b-head__eyebrow {
  margin: 0;
  font-size: var(--text-overline);
  line-height: var(--text-overline--line-height);
  font-weight: 600;
  letter-spacing: var(--tracking-overline);
  text-transform: uppercase;
  color: var(--color-ink-faint);
}
.b-head__title {
  margin: 2px 0 0;
  font-family: var(--font-serif);
  font-style: italic;
  font-weight: 500;
  font-size: var(--text-display);
  line-height: var(--text-display--line-height);
  letter-spacing: var(--tracking-display);
  color: var(--color-ink);
}
</style>
