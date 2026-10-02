<script setup lang="ts">
// The frame of the signed-in app: Karte, Inbox, Profil and what hangs off
// Profil (Einstellungen). The floating tab bar lives here, so it stays put while
// the page behind it changes (docs/DESIGN.md §5). The wizard is not in it: she
// has no tabs to go to until the profile is done.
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

/* docs/MOTION.md. Tab switch: a crossfade, the outgoing page quicker than the
   incoming one (entrances `standard` ease-out, dismissals `exit` ease-in). */
.tab-enter-active {
  transition: opacity var(--duration-standard) ease-out;
}
.tab-leave-active {
  transition: opacity var(--duration-exit) ease-in;
}
.tab-enter-from,
.tab-leave-to {
  opacity: 0;
}

/* A screen pushed from a tab (Einstellungen): it settles in from the side. */
.push-enter-active {
  transition:
    opacity var(--duration-standard) ease-out,
    transform var(--duration-standard) ease-out;
}
.push-leave-active {
  transition: opacity var(--duration-exit) ease-in;
}
.push-enter-from {
  opacity: 0;
  transform: translateX(var(--spacing-lg));
}
.push-leave-to {
  opacity: 0;
}

/* Reduce Motion drops the movement and keeps the crossfade. */
@media (prefers-reduced-motion: reduce) {
  .push-enter-from {
    transform: none;
  }
}
</style>
