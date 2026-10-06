<script setup lang="ts">
// Libellus' top bar (`components/ui/TopBar.vue`): the top of a pushed screen — round glass
// buttons floating over the page's light, back on the left, actions on the right (slot
// `trailing`), an optional small centred title. Pinned under the status bar (`bar-top`) while
// the page scrolls under it, centred on the column on a wide screen; the root keeps its place
// in the page, so content starts below it. Only the buttons take taps.
import CRoundButton from './CRoundButton.vue'

defineProps<{ title?: string; backLabel: string; backTestid?: string }>()
defineEmits<{ back: [] }>()
</script>

<template>
  <div class="bar-top">
    <div class="h-(--size-touch)" />
    <header
      class="bar-top safe-x pointer-events-none fixed inset-x-0 top-0 z-30 mx-auto max-w-(--size-max-content)"
      data-top-bar
    >
      <div class="relative flex h-(--size-touch) items-center justify-between px-inset">
        <CRoundButton class="pointer-events-auto" icon="back" :label="backLabel" :data-testid="backTestid" @click="$emit('back')" />
        <h1 v-if="title" class="absolute left-1/2 -translate-x-1/2 truncate text-body font-medium">{{ title }}</h1>
        <span class="pointer-events-auto flex gap-sm"><slot name="trailing" /></span>
      </div>
    </header>
  </div>
</template>
