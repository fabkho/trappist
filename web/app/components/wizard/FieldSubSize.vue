<script setup lang="ts">
import { moreCopy as copy, SUB_RANGE_LABELS } from '~/copy/more'
import { parseSubCount, SUB_RANGES, subRangeOf, type SubRange } from '~/data/more'

/**
 * SuB-Höhe, how many unread books lie around: one range as a chip (`UiPill` `radio`: a second tap lets it go)
 * and, if she likes, the exact number in a `UiField`. A number lights the range it falls in by itself; picking a
 * different range empties a number that does not belong to it. Shared by the wizard's „Mehr über dich“ and the
 * sheet of Profil bearbeiten (`heading` off there). `testid` is the screen's prefix: `<testid>.subRange.<key>`
 * and `<testid>.subCount`.
 */
const props = withDefaults(defineProps<{ error?: string | null; testid?: string; heading?: boolean; id?: string }>(), {
  error: null,
  testid: 'wizardMore',
  heading: true,
  id: 'more-sub-size',
})
const range = defineModel<SubRange | null>('range', { required: true })
const count = defineModel<string>('count', { required: true })
const emit = defineEmits<{ change: [] }>()

function pick(key: SubRange) {
  const next = range.value === key ? null : key
  range.value = next
  const typed = parseSubCount(count.value).count
  if (typed !== null && (next === null || subRangeOf(typed) !== next)) count.value = ''
  emit('change')
}

// A number lights its range by itself.
watch(count, (text) => {
  const { count: typed } = parseSubCount(text)
  if (typed !== null && range.value !== subRangeOf(typed)) range.value = subRangeOf(typed)
  emit('change')
})
</script>

<template>
  <section class="flex flex-col gap-ms">
    <h2 v-if="heading" :id="`${id}-title`" class="eyebrow">{{ copy.subSize }}</h2>
    <p class="-mt-sm text-caption text-ink-muted">{{ copy.subSizeHint }}</p>
    <div
      class="flex flex-wrap gap-sm"
      role="radiogroup"
      :aria-labelledby="heading ? `${id}-title` : undefined"
      :aria-label="heading ? undefined : copy.subSize"
    >
      <UiPill
        v-for="key in SUB_RANGES"
        :key="key"
        radio
        :pressed="range === key"
        :data-testid="`${props.testid}.subRange.${key}`"
        @click="pick(key)"
      >
        {{ SUB_RANGE_LABELS[key] }}
      </UiPill>
    </div>
    <UiField
      :id="`${id}-count`"
      v-model="count"
      :label="copy.subCountLabel"
      :placeholder="copy.subCountPlaceholder"
      :hint="copy.subCountHint"
      :error="error"
      :error-testid="`${props.testid}.subCountError`"
      type="text"
      inputmode="numeric"
      pattern="[0-9]*"
      maxlength="4"
      autocomplete="off"
      enterkeyhint="done"
      :data-testid="`${props.testid}.subCount`"
    />
  </section>
</template>
