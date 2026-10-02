<script setup lang="ts">
// A quoted passage — a request note, "Über mich". Plain prose by default; the
// flyer's left accent bar and the upright serif are reserved for the one block
// that is a member's own voice (`emphasis`, docs/DESIGN.md §6).
withDefaults(defineProps<{ lead?: string; emphasis?: boolean; tone?: 'ink' | 'muted' }>(), {
  lead: '',
  emphasis: false,
  tone: 'ink',
})
</script>

<template>
  <p v-if="!emphasis" class="text-body" :class="tone === 'muted' ? 'text-ink-muted' : 'text-ink'">
    <span v-if="lead" class="font-semibold text-ink">{{ lead }} </span><slot />
  </p>

  <div v-else class="flex overflow-hidden rounded-sm">
    <span class="w-xs shrink-0 bg-accent" />
    <p class="flex-1 bg-accent-soft p-card font-serif text-quote text-on-accent-soft">
      <span v-if="lead" class="font-semibold text-accent">{{ lead }} </span><slot />
    </p>
  </div>
</template>
