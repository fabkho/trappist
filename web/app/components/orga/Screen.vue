<script setup lang="ts">
// The frame of every Orga sub-screen in layout C (docs/design-sketches/orga), as
// Einstellungen has it: the layer's top bar with the round glass back button
// (→ `backTo`), then the head — an optional mono eyebrow over the large title,
// and the `lead` slot (a sentence, the member's head) under it. `bar` puts a
// short title in the top bar instead, for a screen whose subject is its content
// (Einladung, Wochenende). The back button is `shell.back`, the large title
// `shell.title` (or `titleTestid`, when the title is a datum: a report's reason),
// as the Shell's bar had them.
const props = withDefaults(
  defineProps<{ title: string; backTo: string; backLabel: string; eyebrow?: string; bar?: boolean; titleTestid?: string }>(),
  { eyebrow: undefined, titleTestid: 'shell.title' },
)
</script>

<template>
  <div>
    <UiTopBar :title="bar ? title : undefined" :back-label="backLabel" back-testid="shell.back" @back="navigateTo(props.backTo)" />
    <header v-if="!bar || eyebrow || $slots.lead" class="flex min-w-0 flex-col pt-bar">
      <p v-if="eyebrow" class="eyebrow" data-testid="orga.eyebrow">{{ eyebrow }}</p>
      <h1 v-if="!bar" class="text-large-title" :class="eyebrow ? 'mt-xs' : ''" :data-testid="titleTestid">{{ title }}</h1>
      <slot name="lead" />
    </header>
    <div class="flex flex-col gap-lg" :class="bar && !eyebrow && !$slots.lead ? 'pt-bar' : 'pt-lg'">
      <slot />
    </div>
  </div>
</template>
