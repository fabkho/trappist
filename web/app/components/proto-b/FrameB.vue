<script setup lang="ts">
/**
 * Device window for the B playground: 393 × 852 with the iPhone chrome drawn
 * around it. Same geometry as `proto/Frame.vue`, but the status bar can go
 * light so the night direction stays readable.
 */
withDefaults(defineProps<{ label: string; caption?: string; tone?: 'dark' | 'light' }>(), {
  tone: 'dark',
})
</script>

<template>
  <figure class="pb-frame">
    <figcaption>
      <span class="pb-frame__label">{{ label }}</span>
      <span v-if="caption" class="pb-frame__caption">{{ caption }}</span>
    </figcaption>

    <div class="pb-frame__bezel">
      <div class="pb-frame__screen">
        <slot />

        <div class="pb-frame__status" :class="tone === 'light' ? 'is-light' : 'is-dark'">
          <span class="pb-frame__time">9:41</span>
          <span class="pb-frame__icons">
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

        <div class="pb-frame__island" />
        <div class="pb-frame__home" :class="tone === 'light' ? 'is-light' : 'is-dark'" />
      </div>
    </div>
  </figure>
</template>

<style scoped>
.pb-frame {
  margin: 0;
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  gap: 10px;
}

figcaption {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding-left: 6px;
  font-family: 'Manrope', ui-sans-serif, system-ui, sans-serif;
}

.pb-frame__label {
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: rgb(255 255 255 / 0.92);
}

.pb-frame__caption {
  font-size: 12px;
  color: rgb(255 255 255 / 0.45);
}

.pb-frame__bezel {
  border-radius: 54px;
  background: #0b0b0d;
  padding: 10px;
  box-shadow:
    0 0 0 1px rgb(255 255 255 / 0.08),
    0 26px 60px rgb(0 0 0 / 0.5);
}

.pb-frame__screen {
  position: relative;
  height: 852px;
  width: 393px;
  overflow: hidden;
  border-radius: 44px;
  background: #fff;
  isolation: isolate;
}

.pb-frame__status {
  pointer-events: none;
  position: absolute;
  inset-inline: 0;
  top: 0;
  z-index: 60;
  display: flex;
  height: 54px;
  align-items: center;
  justify-content: space-between;
  padding: 8px 26px 0;
}

.pb-frame__status.is-dark {
  color: #17120f;
}

.pb-frame__status.is-light {
  color: #fff;
}

.pb-frame__time {
  font-family: 'Manrope', ui-sans-serif, system-ui, sans-serif;
  font-size: 15px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.pb-frame__icons {
  display: flex;
  align-items: center;
  gap: 5px;
}

.pb-frame__island {
  pointer-events: none;
  position: absolute;
  top: 11px;
  left: 50%;
  z-index: 60;
  height: 33px;
  width: 120px;
  transform: translateX(-50%);
  border-radius: 999px;
  background: #0b0b0d;
}

.pb-frame__home {
  pointer-events: none;
  position: absolute;
  bottom: 8px;
  left: 50%;
  z-index: 60;
  height: 5px;
  width: 136px;
  transform: translateX(-50%);
  border-radius: 999px;
}

.pb-frame__home.is-dark {
  background: rgb(23 18 15 / 0.3);
}

.pb-frame__home.is-light {
  background: rgb(255 255 255 / 0.45);
}
</style>
