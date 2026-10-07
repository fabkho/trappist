<script setup lang="ts">
// The frame of the signed-in app: Karte, Inbox, Profil and what hangs off
// Profil (Einstellungen). The floating tab bar lives here, so it stays put while
// the page behind it changes (docs/DESIGN.md §5). The wizard is not in it: she
// has no tabs to go to until the profile is done. Tabs change without a
// transition (docs/MOTION.md, Tab); a pushed screen comes and goes with the push
// (plugins/push-transition.client.ts).
</script>

<template>
  <div class="min-h-dvh bg-surface">
    <div class="tab-content mx-auto max-w-(--size-max-content)">
      <slot />
    </div>
    <ShellTabBar />
    <MemberSheetHost />
  </div>
</template>

<style>
/* Room for the notch above and for the pill and the home indicator below. */
.tab-content {
  padding-top: calc(env(safe-area-inset-top) + var(--spacing-lg));
  padding-left: calc(env(safe-area-inset-left) + var(--spacing-screen));
  padding-right: calc(env(safe-area-inset-right) + var(--spacing-screen));
  padding-bottom: calc(
    env(safe-area-inset-bottom) + var(--size-row-min) + var(--spacing-md) * 2 + var(--spacing-lg)
  );
}
</style>
