<script setup lang="ts">
/**
 * A question before something weighty, in the safety sheet's form
 * (`SafetyActionSheet`, "the question"): a card at the bottom over the dim,
 * the title in Lora, the sentence, then the pair of buttons.
 */
defineProps<{ title: string }>()
</script>

<template>
  <div class="absolute inset-0 z-40">
    <div class="absolute inset-0 bg-ink/35" />
    <div
      class="absolute inset-x-0 bottom-0 mx-auto flex max-w-(--size-max-content) flex-col gap-sm px-sm"
      style="padding-bottom: calc(var(--o-safe-bottom) + var(--spacing-sm))"
    >
      <div class="flex flex-col gap-md overflow-hidden rounded-xl bg-surface-lowest px-md py-lg shadow-chrome">
        <slot name="lead" />
        <h2 class="text-center font-serif text-heading font-medium text-ink italic">{{ title }}</h2>
        <div class="flex flex-col gap-sm text-center text-label text-ink-muted"><slot /></div>
        <div class="flex items-center gap-sm"><slot name="actions" /></div>
      </div>
    </div>
  </div>
</template>
