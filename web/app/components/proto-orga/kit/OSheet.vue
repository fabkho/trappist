<script setup lang="ts">
/**
 * A bottom sheet over the screen, frozen open (docs/DESIGN.md §5): the dim, the
 * grabber, a head, the content, and the fixed action footer with a hairline on
 * top and the home indicator's room below. `large` is the large detent.
 */
withDefaults(defineProps<{ title?: string; sub?: string; large?: boolean }>(), { large: false })
</script>

<template>
  <div class="absolute inset-0 z-40">
    <div class="absolute inset-0 bg-ink/35" />
    <div
      class="absolute inset-x-0 bottom-0 mx-auto flex max-w-(--size-max-content) flex-col rounded-t-xl bg-surface-lowest shadow-chrome"
      :class="large ? 'top-[calc(var(--o-safe-top)+var(--spacing-sm))]' : 'max-h-[86%]'"
    >
      <div class="flex justify-center pt-sm pb-xs">
        <span class="h-xs w-[36px] rounded-pill bg-surface-high" />
      </div>
      <div v-if="title" class="px-screen pt-sm pb-md">
        <h2 class="font-serif text-title font-medium text-ink italic">{{ title }}</h2>
        <p v-if="sub" class="mt-xs text-label text-ink-muted">{{ sub }}</p>
      </div>
      <div class="o-scroll min-h-0 flex-1 overflow-y-auto px-screen pb-lg">
        <slot />
      </div>
      <div
        v-if="$slots.footer"
        class="flex flex-col gap-xs border-t-(length:--stroke-hairline) border-outline/50 px-screen pt-md"
        style="padding-bottom: calc(var(--o-safe-bottom) + var(--spacing-sm))"
      >
        <slot name="footer" />
      </div>
    </div>
  </div>
</template>
