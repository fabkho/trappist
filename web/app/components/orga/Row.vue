<script setup lang="ts">
// One row of an `OrgaGroup` (layout C, docs/design-sketches/orga; UiRow's
// measure: a row high, `inset` in, an icon in `inkFaint` or a face on the left,
// the ghost chevron when it leads somewhere, the sub line in mono). A link with
// `to`, a button with `button` (emits `click`), else a plain line. The title is
// `title`, or the default slot when it needs more than a word (then the slot
// sets its own type); `sub` (or the `sub` slot) is the mono line under it,
// `trail` what stands at the end (a value, a badge). `tone` sets the title:
// `accent` is an action in ink ("Sperre aufheben"), `error` one in `error`
// (the icon follows), `muted` a quieter word; `muted` dims the whole row (a
// banned member, a line that is only a hint). `label` is the accessible name
// of a link or button row whose visible text says less.
// Attributes (data-testid, aria-*) land on the row itself.
const props = withDefaults(
  defineProps<{
    to?: string
    button?: boolean
    title?: string
    sub?: string
    chevron?: boolean
    tone?: 'ink' | 'accent' | 'error' | 'muted'
    muted?: boolean
    disabled?: boolean
    label?: string
    /** The sub line wraps instead of being cut (the Protokoll's reasons). */
    wrap?: boolean
  }>(),
  { chevron: undefined, tone: 'ink' },
)
defineEmits<{ click: [] }>()

const NuxtLink = resolveComponent('NuxtLink')
const tag = computed(() => (props.to ? NuxtLink : props.button ? 'button' : 'div'))
const showChevron = computed(() => props.chevron ?? Boolean(props.to))
const interactive = computed(() => Boolean(props.to) || props.button)
const titleTone = { ink: 'text-ink', accent: 'text-ink', error: 'text-error', muted: 'text-ink-muted' } as const
</script>

<template>
  <component
    :is="tag"
    :to="to"
    :type="button ? 'button' : undefined"
    :disabled="button ? disabled : undefined"
    :aria-label="label"
    class="flex min-h-(--size-row) w-full items-center gap-ms px-inset py-sm text-left"
    :class="[
      interactive ? 'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent not-disabled:hover:bg-fill active:bg-fill-strong' : '',
      muted || disabled ? 'opacity-60' : '',
    ]"
    @click="button && !disabled ? $emit('click') : undefined"
  >
    <span v-if="$slots.lead" class="flex shrink-0 items-center justify-center" :class="tone === 'error' ? 'text-error' : 'text-ink-faint'">
      <slot name="lead" />
    </span>

    <span class="min-w-0 flex-1">
      <slot>
        <span class="block truncate text-body" :class="titleTone[tone]">
          {{ title }}
        </span>
      </slot>
      <span v-if="sub || $slots.sub" class="mt-xxs block figures text-meta text-ink-faint" :class="wrap ? '' : 'truncate'"><slot name="sub">{{ sub }}</slot></span>
    </span>

    <slot name="trail" />
    <UiIcon v-if="showChevron" name="chevron" :size="15" bold class="-mr-xs shrink-0 text-ink-ghost" />
  </component>
</template>
