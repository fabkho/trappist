<script setup lang="ts">
// One row of a `ContentGroup` (layout C, docs/design-sketches/orga; UiRow's
// measure): `lead` (a face, or an icon in `inkFaint`), the title and a `sub`
// line in mono, `trail` (a count, a badge, a small button) and the ghost
// chevron when it leads somewhere. `to` makes the whole row a link,
// `button` a button; with a `trail` button inside a link row the link stretches
// over the row under it (`after:absolute`), so both stay reachable. `name` marks
// a member's name or a title (set in Geist like every name in layout C); the
// `accent` tone is an action, in ink.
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
const titleTone = { ink: 'text-ink', accent: 'text-ink', error: 'text-error', muted: 'text-ink-muted' } as const
const focus = 'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent'
</script>

<template>
  <div
    class="relative flex min-h-(--size-row) items-center gap-ms px-inset py-sm"
    :class="[disabled ? 'opacity-60' : '', (to || button) && !disabled ? 'hover:bg-fill active:bg-fill-strong' : '']"
  >
    <span v-if="$slots.lead" class="flex shrink-0 items-center justify-center" :class="tone === 'error' ? 'text-error' : 'text-ink-faint'"><slot name="lead" /></span>

    <div class="min-w-0 flex-1">
      <NuxtLink
        v-if="to"
        :to="to"
        :aria-label="label"
        class="block truncate after:absolute after:inset-0"
        :class="['text-body', titleTone[tone], focus]"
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
        :class="['text-body', titleTone[tone], focus]"
        @click="$emit('click')"
      >
        <slot>{{ title }}</slot>
      </button>
      <p v-else class="truncate" :class="['text-body', titleTone[tone]]">
        <slot>{{ title }}</slot>
      </p>
      <p v-if="sub || $slots.sub" class="mt-xxs truncate figures text-meta text-ink-faint"><slot name="sub">{{ sub }}</slot></p>
    </div>

    <!-- Above the stretched link, so a button in it is its own target. -->
    <span v-if="$slots.trail" class="relative z-10 flex shrink-0 items-center gap-sm"><slot name="trail" /></span>
    <UiIcon v-if="showChevron" name="chevron" :size="15" bold class="-mr-xs shrink-0 text-ink-ghost" />
  </div>
</template>
