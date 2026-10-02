<script setup lang="ts">
import { de } from '~/copy/de'
import { useSessionStore } from '~/stores/session'

// Stands in for the tab bar until the profile wizard and the map land (#5).
// All it has to prove is that the session survived the way in.
const session = useSessionStore()

async function signOut() {
  await session.signOut()
  await navigateTo('/sign-in')
}
</script>

<template>
  <main class="screen-inset flex min-h-dvh flex-col items-center justify-center gap-md bg-surface">
    <!-- No bow here: it is kept for the sign-in and the wizard's last screen
         (docs/DESIGN.md §6), and this one is scaffolding. -->
    <h1 class="font-serif text-display font-medium tracking-display text-ink italic">
      {{ de.app.name }}
    </h1>

    <div class="flex flex-col items-center gap-xs text-center">
      <p class="text-body text-balance text-ink-muted" data-testid="home.signedInAs">
        {{ de.home.signedInAs(session.user?.email ?? '') }}
      </p>
      <p class="text-body text-balance text-ink-muted">{{ de.home.next }}</p>
    </div>

    <AppButton tone="tertiary" :block="false" data-testid="home.signOut" @click="signOut">
      {{ de.home.signOut }}
    </AppButton>
  </main>
</template>
