<script setup lang="ts">
// A time of day in a UiRowGroup, the row `UiDateRow` is for a day: the clock icon, the label, the time, a chevron, and the
// platform's own time picker (an invisible `<input type="time">`) laid over the row, so a phone opens its wheel. `v-model`
// is `HH:MM`, or '' while none is chosen. The layer has no time row (Libellus has no poll with an end time), so this one
// lives in the app next to the poll's composer; it carries `testid` on the input.
const model = defineModel<string>({ required: true })
defineProps<{ label: string; testid: string; invalid?: boolean }>()

/** Desktop browsers open the picker only from their own icon; ask for it on any click. */
function openPicker(event: MouseEvent) {
  const input = event.currentTarget as HTMLInputElement & { showPicker?: () => void }
  try {
    input.showPicker?.()
  } catch {
    // Not allowed here (or already open): the input still takes the click.
  }
}
</script>

<template>
  <UiRow :label="label" icon="clock" chevron class="active:bg-fill-strong">
    <span class="figures text-caption" :class="invalid ? 'text-error' : model ? 'text-ink-muted' : 'text-ink-faint'">{{ model || '–' }}</span>
    <input
      v-model="model"
      type="time"
      class="picker"
      :aria-label="label"
      :aria-invalid="invalid || undefined"
      :data-testid="testid"
      @click="openPicker"
    />
  </UiRow>
</template>

<style scoped>
/* Over the whole row, invisible: the row is what shows, the input what is tapped. */
.picker {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  cursor: pointer;
  appearance: none;
}
</style>
