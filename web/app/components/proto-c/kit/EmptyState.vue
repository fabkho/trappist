<script setup lang="ts">
import Icon from '~/components/proto/Icon.vue'
import { useVariantClasses } from '../variants'

/**
 * docs/DESIGN.md §6: one symbol, one heading line, one sentence, at most one
 * action. Never more.
 */
withDefaults(
  defineProps<{
    icon?: 'map' | 'inbox' | 'person' | 'book' | 'search' | 'heart'
    title: string
    text?: string
  }>(),
  { icon: 'book' },
)

const { heading, prose } = useVariantClasses()
</script>

<template>
  <div class="flex flex-col items-center gap-sm px-[20px] py-xl text-center">
    <Icon :name="icon" :size="40" :stroke="1.3" class="text-ink-faint" />
    <h3 class="mt-xs text-heading font-semibold text-ink" :class="heading">{{ title }}</h3>
    <p v-if="text" class="max-w-[280px] text-body text-ink-muted" :class="prose">{{ text }}</p>
    <div class="mt-sm"><slot /></div>
  </div>
</template>
