<script setup lang="ts">
import { orga } from '~/copy/orga'

// What every Orga screen shows before its content: a quiet placeholder while
// the first read is under way, or the failure with "Erneut laden". A screen
// that already has content keeps it and shows nothing here.
defineProps<{ status: 'idle' | 'loading' | 'ready' | 'error'; error?: string | null; testid: string; rows?: number }>()
defineEmits<{ retry: [] }>()
</script>

<template>
  <div v-if="status === 'error'" class="flex flex-col gap-sm" :data-testid="`${testid}.loadError`">
    <ErrorBanner>{{ error || orga.loadFailed }}</ErrorBanner>
    <AppButton tone="secondary" :data-testid="`${testid}.retry`" @click="$emit('retry')">{{ orga.retry }}</AppButton>
  </div>
  <div
    v-else-if="status === 'loading' || status === 'idle'"
    class="flex flex-col gap-sm"
    role="status"
    :aria-label="orga.loading"
    :data-testid="`${testid}.loading`"
  >
    <div v-for="n in rows ?? 3" :key="n" class="h-(--size-row-min) rounded-lg bg-surface-low" />
  </div>
</template>
