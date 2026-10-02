<script setup lang="ts">
// The input of docs/DESIGN.md §6, in one place: the ruled field label above,
// a hairline that turns into the accent on focus, no floating labels.
// Attributes (type, inputmode, autocomplete, data-testid) are passed straight
// to the input, which is what a screen and a test both want to reach.
defineOptions({ inheritAttrs: false })

// `errorTestid` lets a screen keep its own id on the sentence (`signUp.error`)
// even though the field is the one that draws it.
const props = defineProps<{
  id: string
  label: string
  hint?: string
  error?: string
  errorTestid?: string
}>()

const value = defineModel<string>({ required: true })

// The sentence under the field has to be announced with it, not found by luck.
const describedBy = computed(() => {
  if (props.error) return `${props.id}-error`
  return props.hint ? `${props.id}-hint` : undefined
})
</script>

<template>
  <div class="flex flex-col gap-xs">
    <FieldLabel :input-id="id">{{ label }}</FieldLabel>

    <input
      :id="id"
      v-model="value"
      v-bind="$attrs"
      :aria-invalid="error ? true : undefined"
      :aria-describedby="describedBy"
      class="h-(--size-field) w-full rounded-md bg-surface-lowest px-input-h text-body text-ink placeholder:text-ink-faint focus:border-(length:--stroke-focus) focus:border-accent focus:outline-none"
      :class="
        error
          ? 'border-(length:--stroke-focus) border-error'
          : 'border-(length:--stroke-hairline) border-outline'
      "
    />

    <p v-if="error" :id="`${id}-error`" :data-testid="errorTestid" class="text-caption text-error">
      {{ error }}
    </p>
    <p v-else-if="hint" :id="`${id}-hint`" class="text-caption text-ink-faint">{{ hint }}</p>
  </div>
</template>
