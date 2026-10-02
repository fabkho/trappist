<script setup lang="ts">
// The label of a form question — an input, the code cells, a chip group
// (docs/DESIGN.md §6): uppercase, tracked, in the accent, flanked by two
// hairlines. The rules are what make it read as "answer this", so they belong
// to form labels and nowhere else; everything that only names a part of a
// screen uses `SectionLabel`.
//
// `inputId` ties it to a single control and makes it a real <label>. A group of
// controls has no single target, so it stays a paragraph and the group points
// at it with aria-labelledby.
defineProps<{ inputId?: string; id?: string; center?: boolean }>()
</script>

<template>
  <div class="flex items-center gap-rule">
    <span class="h-px shrink-0 bg-outline" :class="center ? 'flex-1' : 'w-(--size-rule-stub)'" />
    <component
      :is="inputId ? 'label' : 'p'"
      :id="id"
      :for="inputId"
      class="text-overline font-semibold tracking-overline whitespace-nowrap text-accent uppercase"
    >
      <slot />
    </component>
    <span class="h-px flex-1 bg-outline" />
  </div>
</template>
