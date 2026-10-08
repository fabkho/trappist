<script setup lang="ts">
import { orga } from '~/copy/orga'

// What every Orga screen shows before its content: the rows' places breathing in
// Libellus' skeleton wave while the first read is under way, or the failure with
// "Erneut laden". A screen that already has content keeps it and shows nothing here.
defineProps<{ status: 'idle' | 'loading' | 'ready' | 'error'; error?: string | null; testid: string; rows?: number }>()
defineEmits<{ retry: [] }>()
</script>

<template>
  <div v-if="status === 'error'" class="flex flex-col gap-md" :data-testid="`${testid}.loadError`">
    <ErrorBanner>{{ error || orga.loadFailed }}</ErrorBanner>
    <UiButton tone="secondary" block :data-testid="`${testid}.retry`" @click="$emit('retry')">{{ orga.retry }}</UiButton>
  </div>
  <div
    v-else-if="status === 'loading' || status === 'idle'"
    class="flex flex-col gap-sm"
    role="status"
    :aria-label="orga.loading"
    :data-testid="`${testid}.loading`"
  >
    <UiSkeleton v-for="n in rows ?? 3" :key="n" class="h-(--size-row) rounded-md" :wave="(n - 1) / (rows ?? 3)" />
  </div>
</template>
