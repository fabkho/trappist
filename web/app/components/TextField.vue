<script setup lang="ts">
// The input of docs/DESIGN.md §6, in one place: the ruled field label above,
// a hairline that turns into the accent on focus, no floating labels.
// Attributes (type, inputmode, autocomplete, data-testid) are passed straight
// to the input, which is what a screen and a test both want to reach.
//
// `type="date"` stays the platform's own picker (the wheel on iOS, the calendar
// on Android), but drawn like every other field: the value on the left, the
// field's height, a calendar mark on the right; the whole field opens the picker.
defineOptions({ inheritAttrs: false })

// `errorTestid` lets a screen keep its own id on the sentence (`signUp.error`)
// even though the field is the one that draws it. `note` is a standing line
// under the hint or the error (what happens with the answer).
const props = defineProps<{
  id: string
  label: string
  hint?: string
  error?: string
  errorTestid?: string
  note?: string
}>()

const value = defineModel<string>({ required: true })
const attrs = useAttrs()
const isDate = computed(() => attrs.type === 'date')

// The sentence under the field has to be announced with it, not found by luck.
const describedBy = computed(() => {
  const ids: string[] = []
  if (props.error) ids.push(`${props.id}-error`)
  else if (props.hint) ids.push(`${props.id}-hint`)
  if (props.note) ids.push(`${props.id}-note`)
  return ids.length ? ids.join(' ') : undefined
})
</script>

<template>
  <div class="flex flex-col gap-xs">
    <FieldLabel :input-id="id">{{ label }}</FieldLabel>

    <div class="relative">
      <input
        :id="id"
        v-model="value"
        v-bind="$attrs"
        :aria-invalid="error ? true : undefined"
        :aria-describedby="describedBy"
        class="h-(--size-field) w-full rounded-md bg-surface-lowest px-input-h text-body text-ink placeholder:text-ink-faint focus:border-(length:--stroke-focus) focus:border-accent focus:outline-none"
        :class="[
          error ? 'border-(length:--stroke-focus) border-error' : 'border-(length:--stroke-hairline) border-outline',
          isDate ? 'text-field-date relative pr-xxl tabular-nums' : '',
        ]"
      />
      <span
        v-if="isDate"
        class="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-input-h text-ink-faint"
        aria-hidden="true"
      >
        <svg class="size-(--spacing-lg)" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <rect x="4" y="5.4" width="16" height="14.6" rx="2.4" />
          <path d="M4 10h16M8.4 3.6v3.4M15.6 3.6v3.4" />
        </svg>
      </span>
    </div>

    <p v-if="error" :id="`${id}-error`" :data-testid="errorTestid" class="text-caption text-error">
      {{ error }}
    </p>
    <p v-else-if="hint" :id="`${id}-hint`" class="text-caption text-ink-faint" :data-testid="$attrs['data-testid'] ? `${$attrs['data-testid']}Hint` : undefined">
      {{ hint }}
    </p>
    <p v-if="note" :id="`${id}-note`" class="text-caption text-ink-faint" :data-testid="$attrs['data-testid'] ? `${$attrs['data-testid']}Note` : undefined">
      {{ note }}
    </p>
  </div>
</template>

<style>
/* The platform's date input, flattened into the field: WebKit centres the value
   and sizes the box itself, Chromium draws its own picker button. */
.text-field-date {
  -webkit-appearance: none;
  appearance: none;
  display: flex;
  align-items: center;
  min-width: 0;
}
.text-field-date::-webkit-date-and-time-value {
  text-align: left;
  margin: 0;
}
.text-field-date::-webkit-datetime-edit {
  padding: 0;
}
/* The whole field is the picker's button; our calendar mark sits under it. */
.text-field-date::-webkit-calendar-picker-indicator {
  position: absolute;
  inset: 0;
  width: auto;
  height: auto;
  margin: 0;
  opacity: 0;
  cursor: pointer;
}
</style>
