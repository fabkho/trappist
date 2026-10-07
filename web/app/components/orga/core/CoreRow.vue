<script setup lang="ts">
// One row of a `OrgaCoreGroup` (Einstellungen's row: 56 high, `card` inset, an
// icon or a face on the left, a chevron in `inkFaint` when it leads somewhere).
// A link with `to`, a button with `button` (emits `click`), else a plain line.
// `name` sets the title in the serif italic, the way every member's name is set;
// `accent` is a quiet action ("Sperre aufheben"), `danger` one in `error`.
// Attributes (data-testid, aria-*) land on the row itself.
const props = withDefaults(
  defineProps<{
    to?: string
    button?: boolean
    title?: string
    sub?: string
    name?: boolean
    chevron?: boolean
    accent?: boolean
    danger?: boolean
    muted?: boolean
    disabled?: boolean
    /** The sub line wraps instead of being cut (the Protokoll's reasons). */
    wrap?: boolean
  }>(),
  { chevron: undefined },
)
defineEmits<{ click: [] }>()

const NuxtLink = resolveComponent('NuxtLink')
const tag = computed(() => (props.to ? NuxtLink : props.button ? 'button' : 'div'))
const showChevron = computed(() => props.chevron ?? Boolean(props.to))
const interactive = computed(() => Boolean(props.to) || props.button)
</script>

<template>
  <component
    :is="tag"
    :to="to"
    :type="button ? 'button' : undefined"
    :disabled="button ? disabled : undefined"
    class="flex min-h-(--size-row-min) w-full items-center gap-md px-card py-sm text-left"
    :class="[
      interactive ? 'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent active:bg-surface-low' : '',
      muted || disabled ? 'opacity-60' : '',
    ]"
    @click="button && !disabled ? $emit('click') : undefined"
  >
    <span
      v-if="$slots.lead"
      class="flex shrink-0 items-center justify-center"
      :class="danger ? 'text-error' : accent ? 'text-accent' : 'text-ink-muted'"
    >
      <slot name="lead" />
    </span>

    <span class="min-w-0 flex-1">
      <slot>
        <span
          class="block truncate"
          :class="[
            name ? 'font-serif text-body font-semibold italic' : 'text-body',
            danger ? 'font-medium text-error' : accent ? 'font-medium text-accent' : 'text-ink',
          ]"
        >
          {{ title }}
        </span>
      </slot>
      <span v-if="sub || $slots.sub" class="block text-caption text-ink-muted" :class="wrap ? '' : 'truncate'"><slot name="sub">{{ sub }}</slot></span>
    </span>

    <slot name="trail" />
    <span v-if="showChevron" class="shrink-0 text-ink-faint" aria-hidden="true"><ShellIcon name="chevronRight" size="sm" /></span>
  </component>
</template>
