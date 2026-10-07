<script setup lang="ts">
import type { Inline } from '~/content/legal/markdown'

// The inline run of a legal text: plain, bold, a link (a new tab), or a
// placeholder of a draft, marked on `accentSoft`.
defineProps<{ inlines: Inline[] }>()
</script>

<template>
  <template v-for="(part, index) in inlines" :key="index">
    <strong v-if="part.kind === 'strong'" class="font-medium text-ink">{{ part.text }}</strong>
    <a
      v-else-if="part.kind === 'link'"
      :href="part.href"
      target="_blank"
      rel="noopener"
      class="text-accent-ink underline decoration-hairline-strong underline-offset-3"
    >{{ part.text }}</a>
    <mark
      v-else-if="part.kind === 'placeholder'"
      class="rounded-sm bg-accent-soft px-xs text-accent-ink"
      data-testid="legal.placeholder"
    >{{ part.text }}</mark>
    <template v-else>{{ part.text }}</template>
  </template>
</template>
