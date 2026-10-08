<script setup lang="ts" generic="K extends string">
// A segmented choice (Mitglieder's filters, Meldungen's Offen / Erledigt) on the
// layer's UiSegmented (layout C): the lit surface slides to the chosen segment,
// a radio group to a screen reader, the arrow keys move between segments. A
// count, where there is one, stands in mono after the word. Each segment is
// `<testid>.<key>`.
const props = defineProps<{ options: ReadonlyArray<{ key: K; label: string; count?: number }>; label: string; testid: string }>()
const model = defineModel<K>({ required: true })

const segments = computed(() => props.options.map((o) => ({ value: o.key, label: o.count ? `${o.label} ${o.count}` : o.label, count: o.count, word: o.label })))
</script>

<template>
  <UiSegmented v-model="model" :options="segments" :label="label" :testid="testid">
    <template #option="{ option }">
      <span class="truncate">{{ segments.find((s) => s.value === option.value)?.word }}</span>
      <span v-if="segments.find((s) => s.value === option.value)?.count" class="figures text-meta text-ink-faint">
        {{ segments.find((s) => s.value === option.value)?.count }}
      </span>
    </template>
  </UiSegmented>
</template>
