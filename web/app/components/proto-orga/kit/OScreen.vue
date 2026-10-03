<script setup lang="ts">
import OTabBar from './OTabBar.vue'

/**
 * A screen inside a frame: the scrolling page with the padding of
 * `layouts/tabs.vue` (safe area + `lg` on top, the screen margin at the sides,
 * room for the floating tab bar below), the tab bar, and a layer for sheets.
 * `scroll` starts the page scrolled, to show what lies below the fold.
 */
const props = withDefaults(
  defineProps<{
    tab?: 'karte' | 'inbox' | 'profil' | 'orga' | null
    admin?: boolean
    scroll?: number
    /** A screen with its own footer (a form's save button) instead of the tab bar. */
    bare?: boolean
    /** No open report in this state: the Orga tab loses its dot. */
    noReports?: boolean
  }>(),
  { tab: 'orga', admin: true, scroll: 0, bare: false, noReports: false },
)

const scroller = ref<HTMLElement>()
onMounted(() => {
  if (props.scroll && scroller.value) scroller.value.scrollTop = props.scroll
})
</script>

<template>
  <div class="absolute inset-0">
    <div ref="scroller" class="o-scroll absolute inset-0 overflow-y-auto">
      <div class="o-page mx-auto max-w-(--size-max-content)" :class="bare ? 'o-page--bare' : ''">
        <slot />
      </div>
    </div>
    <slot name="footer" />
    <OTabBar v-if="tab && !bare" :active="tab" :admin="admin" :dot="!noReports" />
    <slot name="overlay" />
  </div>
</template>

<style>
.o-scroll {
  scrollbar-width: none;
}
.o-scroll::-webkit-scrollbar {
  display: none;
}
.o-page {
  padding-top: calc(var(--o-safe-top) + var(--spacing-lg));
  padding-left: var(--spacing-screen);
  padding-right: var(--spacing-screen);
  padding-bottom: calc(var(--o-safe-bottom) + var(--size-row-min) + var(--spacing-md) * 2 + var(--spacing-lg));
}
.o-page--bare {
  padding-bottom: calc(var(--o-safe-bottom) + var(--size-button) + var(--spacing-md) * 2 + var(--spacing-lg));
}
</style>
