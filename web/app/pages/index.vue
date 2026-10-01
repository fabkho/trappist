<script setup lang="ts">
// Placeholder until the auth screens land. Shows whether the build has its
// Supabase config, mirroring the iOS root view.
const parsed = parseAppConfig(useRuntimeConfig().public)

const status = computed(() => {
  if (parsed.ok) return `Backend: ${new URL(parsed.config.supabaseUrl).host}`
  if (parsed.problem.kind === 'missing') return `Fehlt: ${parsed.problem.key} (web/.env)`
  return `Ungültige URL: ${parsed.problem.value}`
})
</script>

<template>
  <main class="flex min-h-dvh flex-col items-center justify-center gap-md bg-surface">
    <h1 class="font-serif text-display font-semibold tracking-display text-ink">Trappist</h1>
    <p
      class="rounded-pill bg-surface-lowest/70 px-md py-sm text-caption text-ink-muted shadow-card backdrop-blur"
      data-testid="root.configStatus"
    >
      {{ status }}
    </p>
  </main>
</template>
