<script setup lang="ts">
// The frame of the signed-in app in layout C, Libellus' tabs layout: Karte,
// Friends, Profil, Orga and what hangs off them. One column of `maxContent`
// (hairlines left and right on a wide screen) with the floating glass tab bar
// over it all (ShellTabBar on UiTabBar), so it stays put while the page behind
// it changes (docs/DESIGN.md §5). No avatar in a header: Profil is a tab. The
// wizard is not in it: she has no tabs to go to until the profile is done.
//
// The page draws its own head (Friends: the date eyebrow over the greeting).
// The column pads it — the screen's margins, room for the status bar above and
// for the tab bar below — unless the page asks to bleed (`definePageMeta({
// tabsBleed: true })`: Mein Profil's light edge to edge, a full-screen map);
// such a page keeps only the tab bar's room and pads itself.
//
// The top scroll edge: a thin veil of the room colour at the very top once
// something has scrolled under it, so a status bar's clock stays legible. It
// never takes a tap.
//
// Tabs change without a transition (docs/MOTION.md, Tab); a pushed screen comes
// and goes with the push (plugins/push-transition.client.ts).
const route = useRoute()
const bleed = computed(() => route.meta.tabsBleed === true)

const scrolled = ref(false)
const measureScroll = () => (scrolled.value = window.scrollY > 0)
onMounted(() => {
  measureScroll()
  window.addEventListener('scroll', measureScroll, { passive: true })
})
onBeforeUnmount(() => window.removeEventListener('scroll', measureScroll))
</script>

<template>
  <div
    class="safe-x mx-auto flex min-h-dvh w-full max-w-(--size-max-content) flex-col bg-surface sm:border-x-(length:--stroke-hairline) sm:border-hairline"
  >
    <main class="clear-tab-bar flex-1" :class="!bleed && 'tab-content'">
      <slot />
    </main>

    <div
      class="scroll-edge pointer-events-none fixed inset-x-0 top-0 z-20"
      :class="scrolled ? 'opacity-100' : 'opacity-0'"
      aria-hidden="true"
      data-testid="shell.scrollEdge"
    />
    <ShellTabBar />
    <MemberSheetHost />
  </div>
</template>

<style scoped>
/* The screen's margins and the status bar's room above. The tab bar's room below
   is `clear-tab-bar`'s. */
.tab-content {
  padding-top: calc(var(--safe-area-top) + var(--spacing-lg));
  padding-right: var(--spacing-screen);
  padding-left: var(--spacing-screen);
}

/* Solid room colour behind the status bar's glyphs (the top inset), then a short
   fade to nothing; the page shows through it unblurred. */
.scroll-edge {
  height: calc(var(--safe-area-top) + var(--spacing-ms));
  background: linear-gradient(
    to bottom,
    var(--color-surface) var(--safe-area-top),
    color-mix(in srgb, var(--color-surface) 70%, transparent) calc(var(--safe-area-top) + var(--spacing-xs)),
    transparent
  );
  transition: opacity var(--duration-quick) var(--ease-standard);
}
</style>
