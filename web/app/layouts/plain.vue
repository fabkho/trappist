<script setup lang="ts">
// A pushed screen of the signed-in app: the same column as the tabs layout, safe areas and scroll veil, but
// without the floating tab bar (Communities discovery and its preview sheet, docs/plans/chat-list-and-communities.md C1/C2).
const scrolled = ref(false)
const measureScroll = () => (scrolled.value = window.scrollY > 0)
onMounted(() => {
  measureScroll()
  window.addEventListener('scroll', measureScroll, { passive: true })
})
onBeforeUnmount(() => window.removeEventListener('scroll', measureScroll))
onMounted(() => useWhatsNew().check())
</script>

<template>
  <div
    class="safe-x mx-auto flex min-h-dvh w-full max-w-(--size-max-content) flex-col bg-surface pb-[calc(var(--spacing-xxl)+var(--safe-area-bottom))] sm:border-x-(length:--stroke-hairline) sm:border-hairline"
  >
    <main class="flex-1 px-screen">
      <slot />
    </main>

    <div
      class="scroll-edge pointer-events-none fixed inset-x-0 top-0 z-20"
      :class="scrolled ? 'opacity-100' : 'opacity-0'"
      aria-hidden="true"
      data-testid="shell.scrollEdge"
    />
    <MemberSheetHost />
    <ShellWhatsNewSheet />
  </div>
</template>

<style scoped>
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
