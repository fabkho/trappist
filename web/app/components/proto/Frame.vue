<script setup lang="ts">
// An iPhone-sized window (393 × 852) with the device chrome drawn around it, so
// the screens can be judged at the size they will actually be used at.
defineProps<{ index: number; label: string; caption?: string }>()
</script>

<template>
  <figure class="m-0 flex shrink-0 flex-col gap-3">
    <figcaption class="flex items-baseline gap-2 pl-2">
      <span class="font-sans text-[11px] font-semibold tabular-nums text-neutral-500">{{
        String(index).padStart(2, '0')
      }}</span>
      <span class="font-sans text-[13px] font-semibold text-neutral-800">{{ label }}</span>
      <span v-if="caption" class="font-sans text-[12px] text-neutral-500">{{ caption }}</span>
    </figcaption>

    <div class="rounded-[54px] bg-[#17120F] p-[10px] shadow-[0_18px_44px_rgba(23,18,15,0.28)]">
      <div class="relative h-[852px] w-[393px] overflow-hidden rounded-[44px] bg-surface text-ink">
        <slot />

        <!-- Device chrome: status bar, island, home indicator. -->
        <div
          class="pointer-events-none absolute inset-x-0 top-0 z-30 flex h-[54px] items-center justify-between px-[26px] pt-[8px]"
        >
          <span class="text-[15px] font-semibold tabular-nums text-ink">9:41</span>
          <span class="flex items-center gap-[5px] text-ink">
            <svg width="17" height="11" viewBox="0 0 17 11" fill="currentColor" aria-hidden="true">
              <rect x="0" y="7.5" width="3" height="3.5" rx="1" />
              <rect x="4.6" y="5.5" width="3" height="5.5" rx="1" />
              <rect x="9.2" y="3" width="3" height="8" rx="1" />
              <rect x="13.8" y="0.5" width="3" height="10.5" rx="1" />
            </svg>
            <svg width="16" height="11" viewBox="0 0 16 11" fill="none" aria-hidden="true">
              <path
                d="M1 3.6a10.5 10.5 0 0 1 14 0M3.6 6.3a6.8 6.8 0 0 1 8.8 0"
                stroke="currentColor"
                stroke-width="1.6"
                stroke-linecap="round"
              />
              <circle cx="8" cy="9.3" r="1.3" fill="currentColor" />
            </svg>
            <svg width="26" height="12" viewBox="0 0 26 12" fill="none" aria-hidden="true">
              <rect x="0.6" y="0.6" width="21" height="10.8" rx="3.2" stroke="currentColor" stroke-opacity="0.4" />
              <rect x="2.2" y="2.2" width="15" height="7.6" rx="2" fill="currentColor" />
              <path d="M23.4 4.2v3.6a2 2 0 0 0 0-3.6Z" fill="currentColor" fill-opacity="0.4" />
            </svg>
          </span>
        </div>
        <div class="pointer-events-none absolute top-[11px] left-1/2 z-30 h-[33px] w-[120px] -translate-x-1/2 rounded-full bg-[#17120F]" />
        <div class="pointer-events-none absolute bottom-[8px] left-1/2 z-30 h-[5px] w-[136px] -translate-x-1/2 rounded-full bg-ink/25" />
      </div>
    </div>
  </figure>
</template>
