<script setup lang="ts">
import { provideFrame, type Device, type VariantKey } from '../-variant'

/**
 * One device with the app inside: an iPhone (393 × 852, status bar, island,
 * home indicator) or a desktop browser window (1280 × 800) that proves the
 * screen degrades to a centred column. The single place a variant enters the
 * tree: provided per frame, so the Vergleich view shows A, B and C side by side.
 */
const props = withDefaults(
  defineProps<{ variant: VariantKey; device?: Device; label?: string; caption?: string }>(),
  { device: 'phone' },
)

provideFrame(toRef(props, 'variant'), toRef(props, 'device'))
</script>

<template>
  <figure class="m-0 flex shrink-0 flex-col gap-2">
    <figcaption v-if="label" class="flex items-baseline gap-2 pl-2">
      <span class="font-sans text-[13px] font-semibold text-neutral-800">{{ label }}</span>
      <span v-if="caption" class="font-sans text-[12px] text-neutral-500">{{ caption }}</span>
    </figcaption>

    <!-- Phone -->
    <div v-if="device === 'phone'" class="rounded-[54px] bg-[#17120F] p-[10px] shadow-[0_18px_44px_rgba(23,18,15,0.22)]">
      <div
        class="o-device relative h-[852px] w-[393px] overflow-hidden rounded-[44px] bg-surface font-sans text-ink"
        style="--o-safe-top: 54px; --o-safe-bottom: 34px"
      >
        <slot />

        <!-- Status bar: opaque, like the installed app's (status-bar-style default) -->
        <div class="pointer-events-none absolute inset-x-0 top-0 z-30 h-[54px] bg-surface" />
        <div class="pointer-events-none absolute inset-x-0 top-0 z-50 flex h-[54px] items-center justify-between px-[30px] pt-[6px]">
          <span class="font-sans text-[15px] font-semibold text-ink tabular-nums">9:41</span>
          <span class="flex items-center gap-[5px] text-ink">
            <svg width="17" height="11" viewBox="0 0 17 11" fill="currentColor" aria-hidden="true">
              <rect x="0" y="7.5" width="3" height="3.5" rx="1" />
              <rect x="4.6" y="5.5" width="3" height="5.5" rx="1" />
              <rect x="9.2" y="3" width="3" height="8" rx="1" />
              <rect x="13.8" y="0.5" width="3" height="10.5" rx="1" />
            </svg>
            <svg width="16" height="11" viewBox="0 0 16 11" fill="none" aria-hidden="true">
              <path d="M1 3.6a10.5 10.5 0 0 1 14 0M3.6 6.3a6.8 6.8 0 0 1 8.8 0" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
              <circle cx="8" cy="9.3" r="1.3" fill="currentColor" />
            </svg>
            <svg width="26" height="12" viewBox="0 0 26 12" fill="none" aria-hidden="true">
              <rect x="0.6" y="0.6" width="21" height="10.8" rx="3.2" stroke="currentColor" stroke-opacity="0.4" />
              <rect x="2.2" y="2.2" width="15" height="7.6" rx="2" fill="currentColor" />
              <path d="M23.4 4.2v3.6a2 2 0 0 0 0-3.6Z" fill="currentColor" fill-opacity="0.4" />
            </svg>
          </span>
        </div>
        <div class="pointer-events-none absolute top-[11px] left-1/2 z-50 h-[33px] w-[120px] -translate-x-1/2 rounded-full bg-[#17120F]" />
        <div class="pointer-events-none absolute bottom-[8px] left-1/2 z-50 h-[5px] w-[136px] -translate-x-1/2 rounded-full bg-ink/25" />
      </div>
    </div>

    <!-- Desktop browser -->
    <div v-else class="overflow-hidden rounded-[12px] bg-[#E9E6E2] shadow-[0_18px_44px_rgba(23,18,15,0.18)] ring-1 ring-black/10">
      <div class="flex h-[40px] items-center gap-3 px-4">
        <span class="flex gap-[7px]">
          <span class="size-[12px] rounded-full bg-[#EC6A5E]" />
          <span class="size-[12px] rounded-full bg-[#F4BF4F]" />
          <span class="size-[12px] rounded-full bg-[#61C554]" />
        </span>
        <span class="mx-auto flex h-[26px] w-[420px] items-center justify-center gap-2 rounded-[7px] bg-white/80 font-sans text-[12px] text-neutral-600">
          <svg width="10" height="12" viewBox="0 0 10 12" fill="none" aria-hidden="true"><rect x="1" y="5" width="8" height="6" rx="1.5" stroke="currentColor" /><path d="M3 5V3.5a2 2 0 0 1 4 0V5" stroke="currentColor" /></svg>
          trappist.app/orga
        </span>
        <span class="w-[52px]" />
      </div>
      <div
        class="o-device relative h-[800px] w-[1280px] overflow-hidden bg-surface font-sans text-ink"
        style="--o-safe-top: 0px; --o-safe-bottom: 0px"
      >
        <slot />
      </div>
    </div>
  </figure>
</template>
