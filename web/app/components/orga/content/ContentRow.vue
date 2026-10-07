<script setup lang="ts">
import ContentIcon from './ContentIcon.vue'

// One row of a `ContentGroup` (Orga variant C "Liste"): `lead` (a face or an
// icon), the title and a `sub` line, `trail` (a count, a badge, a small button)
// and a chevron when it leads somewhere. `to` makes the whole row a link,
// `button` a button; with a `trail` button inside a link row the link stretches
// over the row under it (`after:absolute`), so both stay reachable. `name` sets
// the title in the serif italic, the way every member's name and title is set.
const props = withDefaults(
  defineProps<{
    title?: string
    sub?: string
    to?: string
    button?: boolean
    name?: boolean
    chevron?: boolean
    tone?: 'ink' | 'accent' | 'error' | 'muted'
    label?: string
    disabled?: boolean
  }>(),
  { chevron: undefined, tone: 'ink', button: false, name: false, disabled: false },
)
defineEmits<{ click: [] }>()

const showChevron = computed(() => props.chevron ?? !!props.to)
const titleTone = { ink: 'text-ink', accent: 'font-medium text-accent', error: 'font-medium text-error', muted: 'text-ink-muted' } as const
const focus = 'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent'
</script>

<template>
  <div class="relative flex min-h-(--size-row-min) items-center gap-md px-card py-sm" :class="disabled ? 'opacity-60' : ''">
    <span v-if="$slots.lead" class="flex shrink-0 items-center justify-center"><slot name="lead" /></span>

    <div class="min-w-0 flex-1">
      <NuxtLink
        v-if="to"
        :to="to"
        :aria-label="label"
        class="block truncate after:absolute after:inset-0"
        :class="[name ? 'font-serif text-body font-semibold italic' : 'text-body', titleTone[tone], focus]"
        data-testid="orga.rowLink"
      >
        <slot>{{ title }}</slot>
      </NuxtLink>
      <button
        v-else-if="button"
        type="button"
        :aria-label="label"
        :disabled="disabled"
        class="block w-full truncate text-left after:absolute after:inset-0"
        :class="[name ? 'font-serif text-body font-semibold italic' : 'text-body', titleTone[tone], focus]"
        @click="$emit('click')"
      >
        <slot>{{ title }}</slot>
      </button>
      <p v-else class="truncate" :class="[name ? 'font-serif text-body font-semibold italic' : 'text-body', titleTone[tone]]">
        <slot>{{ title }}</slot>
      </p>
      <p v-if="sub || $slots.sub" class="truncate text-caption text-ink-muted"><slot name="sub">{{ sub }}</slot></p>
    </div>

    <!-- Above the stretched link, so a button in it is its own target. -->
    <span v-if="$slots.trail" class="relative z-10 flex shrink-0 items-center gap-sm"><slot name="trail" /></span>
    <span v-if="showChevron" class="shrink-0 text-ink-faint" aria-hidden="true"><ContentIcon name="chevronRight" size="sm" /></span>
  </div>
</template>
