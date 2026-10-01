<script setup lang="ts">
// iOS status bar, drawn so a frame looks like a phone and not like a web page.
// Sits above everything in a frame; `Frame.vue` renders it, screens never do.
</script>

<template>
  <div
    class="pointer-events-none absolute inset-x-0 top-0 z-30 flex h-[54px] items-center justify-between px-[26px] pt-[8px]"
  >
    <span class="font-sans text-[15px] font-semibold tabular-nums text-ink">9:41</span>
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
</template>
