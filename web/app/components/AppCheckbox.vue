<script setup lang="ts">
// A 44-high row so the whole line is the touch target; the label is the slot,
// and it may contain a link (the privacy policy at signup).
//
// The box is the native input, restyled — not a hidden input with a drawing
// next to it: assistive technology and a test both have to be able to tick it.
defineOptions({ inheritAttrs: false })

const checked = defineModel<boolean>({ required: true })
</script>

<template>
  <label class="flex min-h-(--size-touch) items-start gap-sm py-xs">
    <span class="relative mt-px flex size-(--size-checkbox) shrink-0">
      <input
        v-model="checked"
        type="checkbox"
        v-bind="$attrs"
        class="peer size-full appearance-none rounded-sm border-(length:--stroke-focus) border-outline bg-surface-lowest checked:border-accent checked:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      />
      <svg
        class="pointer-events-none absolute inset-0 m-auto hidden text-on-accent peer-checked:block"
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="m5.2 12.6 4.6 4.6L18.8 7" />
      </svg>
    </span>

    <span class="text-caption text-ink-muted"><slot /></span>
  </label>
</template>
