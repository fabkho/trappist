<script setup lang="ts">
import { computed } from 'vue'
import { useMotifs } from '../variants'

/**
 * The small mark above a block — in two kinds, because the review found the
 * rule-flanked label earns its weight on a form and overstays everywhere else:
 *
 * - `kind="field"` — the label of an input, of the code cells, of a chip group
 *   that asks a question. It says "answer this".
 * - `kind="section"` (default) — the mark above a part of a screen: Gespräche,
 *   Top 3, Konto. It only names what follows.
 *
 * V1 draws both plain in inkFaint (docs/DESIGN.md). V2 and V3 draw both in the
 * accent between hairlines — the "—— BISHERIGE VERLAGSPARTNER ——" line of the
 * flyer. V4 keeps that line for fields only and gives sections their own calm
 * label, so the rule stays a form signal.
 */
const props = withDefaults(defineProps<{ center?: boolean; kind?: 'field' | 'section' }>(), {
  center: false,
  kind: 'section',
})

const motifs = useMotifs()

const ruled = computed(
  () =>
    motifs.value.ruledOverlines === 'all' ||
    (motifs.value.ruledOverlines === 'fields' && props.kind === 'field'),
)

/** The section label of the variant that reserves the rule for fields (V4). */
const quiet = computed(() => !ruled.value && motifs.value.ruledOverlines === 'fields')
</script>

<template>
  <div v-if="ruled" class="flex items-center gap-[10px]">
    <span class="h-px shrink-0 bg-outline" :class="center ? 'flex-1' : 'w-[14px]'" />
    <span class="text-overline font-semibold tracking-[1.6px] whitespace-nowrap text-accent uppercase">
      <slot />
    </span>
    <span class="h-px flex-1 bg-outline" />
  </div>

  <p
    v-else-if="quiet"
    class="text-caption font-semibold text-ink-muted"
    :class="center ? 'text-center' : ''"
  >
    <slot />
  </p>

  <p
    v-else
    class="text-overline font-semibold tracking-overline text-ink-faint uppercase"
    :class="center ? 'text-center' : ''"
  >
    <slot />
  </p>
</template>
