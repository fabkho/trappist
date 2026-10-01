<script setup lang="ts">
import { computed } from 'vue'
import { useVariantClasses } from '../variants'

/**
 * A quoted passage — a request note, "Über mich". V1 sets it as plain prose.
 * V2 always gives it the flyer's left accent bar on accentSoft. V3 only does so
 * where the screen marks it (`<Callout emphasis>`), which by the round's rules
 * is the "Über mich" block and nothing else.
 */
const props = withDefaults(defineProps<{ lead?: string; emphasis?: boolean; tone?: 'ink' | 'muted' }>(), {
  lead: '',
  emphasis: false,
  tone: 'ink',
})

const { motifs, prose } = useVariantClasses()
const bar = computed(
  () => motifs.value.calloutBar === 'always' || (motifs.value.calloutBar === 'emphasis' && props.emphasis),
)
</script>

<template>
  <p v-if="!bar" class="text-body" :class="[tone === 'muted' ? 'text-ink-muted' : 'text-ink', prose]">
    <span v-if="lead" class="font-semibold text-ink">{{ lead }} </span><slot />
  </p>

  <div v-else class="flex overflow-hidden rounded-sm">
    <span class="w-[4px] shrink-0 bg-accent" />
    <p class="flex-1 bg-accent-soft px-md py-[14px] font-serif text-body leading-[26px] text-on-accent-soft">
      <span v-if="lead" class="font-semibold text-accent">{{ lead }} </span><slot />
    </p>
  </div>
</template>
