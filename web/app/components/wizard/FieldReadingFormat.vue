<script setup lang="ts">
import { moreCopy as copy, READING_FORMAT_LABELS } from '~/copy/more'
import { READING_FORMATS, type ReadingFormat } from '~/data/more'

/**
 * Lese-Format (Print/Buch, eBook, Hörbuch): any of the three, or none. Chips (`UiPill`, as Drink and Hobbys);
 * shared by the wizard's „Mehr über dich“ and the sheet of Profil bearbeiten (`heading` off there: the sheet's
 * title says what it is). `testid` is the screen's prefix: `<testid>.format.<key>`.
 */
const props = withDefaults(defineProps<{ error?: string | null; testid?: string; heading?: boolean }>(), {
  error: null,
  testid: 'wizardMore',
  heading: true,
})
const model = defineModel<ReadingFormat[]>({ required: true })
const emit = defineEmits<{ change: [] }>()

function toggle(key: ReadingFormat) {
  model.value = model.value.includes(key) ? model.value.filter((other) => other !== key) : [...model.value, key]
  emit('change')
}
</script>

<template>
  <section class="flex flex-col gap-ms">
    <h2 v-if="heading" id="more-format" class="eyebrow">{{ copy.readingFormat }}</h2>
    <div
      class="flex flex-wrap gap-sm"
      role="group"
      :aria-labelledby="heading ? 'more-format' : undefined"
      :aria-label="heading ? undefined : copy.readingFormat"
      aria-describedby="more-format-hint"
    >
      <UiPill
        v-for="key in READING_FORMATS"
        :key="key"
        :pressed="model.includes(key)"
        :data-testid="`${props.testid}.format.${key}`"
        @click="toggle(key)"
      >
        {{ READING_FORMAT_LABELS[key] }}
      </UiPill>
    </div>
    <p v-if="error" id="more-format-hint" class="text-footnote text-error" role="alert">{{ error }}</p>
    <p v-else id="more-format-hint" class="text-footnote text-ink-faint" :data-testid="`${props.testid}.formatHint`">
      {{ copy.readingFormatHint }}
    </p>
  </section>
</template>
