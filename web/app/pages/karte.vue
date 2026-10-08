<script setup lang="ts">
import { shell } from '~/copy/shell'

// Karte (SPEC.md §4.3): the locked state for an unfinished profile (ShellGate),
// the map for a finished one. Layout C keeps the map itself as it was, in the
// theme's palette, with glass chrome floating over it and no avatar on top
// (Profil is a tab). The page stays in memory across tab switches (`keepalive`): coming back
// shows the same map at once, at the same place and zoom, with its tiles; MapScreen pauses its
// measuring and loading while the page is away and refreshes when it returns.
definePageMeta({ layout: 'tabs', keepalive: true })
useHead({ title: shell.tabs.karte })
</script>

<template>
  <div>
    <ShellGate kind="karte">
      <MapScreen />
    </ShellGate>
  </div>
</template>
