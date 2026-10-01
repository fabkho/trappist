<script setup lang="ts">
// The input of docs/DESIGN.md §6, in one place: label above in caption, hairline
// that turns accent on focus, no floating labels. Attributes (type, inputmode,
// autocomplete, data-testid) are passed straight to the input, which is what a
// screen and a test both want to reach.
defineOptions({ inheritAttrs: false })

defineProps<{ id: string; label: string; hint?: string }>()

const value = defineModel<string>({ required: true })
</script>

<template>
  <div class="flex flex-col gap-xs">
    <label :for="id" class="text-caption text-ink-muted">{{ label }}</label>
    <input
      :id="id"
      v-model="value"
      v-bind="$attrs"
      class="w-full rounded-md border border-outline bg-surface-lowest px-input-h py-input-v text-body text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none"
    />
    <p v-if="hint" class="text-caption text-ink-faint">{{ hint }}</p>
  </div>
</template>
