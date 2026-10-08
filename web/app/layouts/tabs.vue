<script setup lang="ts">
// The frame of the signed-in app in layout C, Libellus' tabs layout: Karte,
// Friends, Profil, Orga and what hangs off them. One column of `maxContent`
// (hairlines left and right on a wide screen) with the floating glass tab bar
// over it all (ShellTabBar on UiTabBar), so it stays put while the page behind
// it changes (docs/DESIGN.md §5). No avatar in a header: Profil is a tab. The
// wizard is not in it: she has no tabs to go to until the profile is done.
//
// The column pads every tab page alike: the screen's margins, `lg` above and
// the tab bar's room below. The status bar's room is the page's own: its head
// carries `bar-top` (Friends' date eyebrow and greeting, Mein Profil's head,
// Orga's large title). Karte's map fills the screen itself.
//
// The top scroll edge: a thin veil of the room colour at the very top once
// something has scrolled under it, so a status bar's clock stays legible. It
// never takes a tap.
//
// Tabs change without a transition (docs/MOTION.md, Tab); a pushed screen comes
// and goes with the push (plugins/push-transition.client.ts).
const scrolled = ref(false)
const measureScroll = () => (scrolled.value = window.scrollY > 0)
onMounted(() => {
  measureScroll()
  window.addEventListener('scroll', measureScroll, { passive: true })
})
onBeforeUnmount(() => window.removeEventListener('scroll', measureScroll))

// Was ist neu after an update, once per device (composables/useWhatsNew.ts). This layout is only the
// signed-in app: the sign-in screens and the wizard never show it. Einstellungen opens the same sheet.
onMounted(() => useWhatsNew().check())
</script>

<template>
  <div
    class="safe-x mx-auto flex min-h-dvh w-full max-w-(--size-max-content) flex-col bg-surface sm:border-x-(length:--stroke-hairline) sm:border-hairline"
  >
    <main class="clear-tab-bar flex-1 px-screen pt-lg">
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
    <ShellWhatsNewSheet />
  </div>
</template>

<style scoped>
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
