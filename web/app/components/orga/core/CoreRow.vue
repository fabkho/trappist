<script setup lang="ts">
// One row of a `OrgaCoreGroup` (layout C, docs/design-sketches/orga; UiRow's
// measure: a row high, `inset` in, an icon in `inkFaint` or a face on the left,
// the ghost chevron when it leads somewhere, the sub line in mono). A link with
// `to`, a button with `button` (emits `click`), else a plain line. `name` marks
// a member's name (set in Geist like every name in layout C); `accent` is an
// action in ink ("Sperre aufheben"), `danger` one in `error`.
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
    class="flex min-h-(--size-row) w-full items-center gap-ms px-inset py-sm text-left"
    :class="[
      interactive ? 'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent not-disabled:hover:bg-fill active:bg-fill-strong' : '',
      muted || disabled ? 'opacity-60' : '',
    ]"
    @click="button && !disabled ? $emit('click') : undefined"
  >
    <span v-if="$slots.lead" class="flex shrink-0 items-center justify-center" :class="danger ? 'text-error' : 'text-ink-faint'">
      <slot name="lead" />
    </span>

    <span class="min-w-0 flex-1">
      <slot>
        <span class="block truncate text-body" :class="danger ? 'text-error' : 'text-ink'">
          {{ title }}
        </span>
      </slot>
      <span v-if="sub || $slots.sub" class="mt-xxs block figures text-meta text-ink-faint" :class="wrap ? '' : 'truncate'"><slot name="sub">{{ sub }}</slot></span>
    </span>

    <slot name="trail" />
    <UiIcon v-if="showChevron" name="chevron" :size="15" bold class="-mr-xs shrink-0 text-ink-ghost" />
  </component>
</template>
