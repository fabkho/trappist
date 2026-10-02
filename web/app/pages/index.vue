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
    <h1 class="font-serif text-display tracking-display text-ink">{{ de.app.name }}</h1>

    <p class="text-body text-ink-muted" data-testid="home.signedInAs">
      {{ de.home.signedInAs(session.user?.email ?? '') }}
    </p>
    <p class="text-caption text-ink-faint">{{ de.home.next }}</p>

    <button
      type="button"
      class="min-h-(--size-touch) text-label text-accent"
      data-testid="home.signOut"
      @click="signOut"
    >
      {{ de.home.signOut }}
    </button>
  </main>
</template>
