<script setup lang="ts">
import { shell } from '~/copy/shell'

// Karte (SPEC.md §4.3): the locked state for an unfinished profile (ShellGate),
// the map for a finished one. Layout C keeps the map itself as it was, in the
// theme's palette, with glass chrome floating over it and no avatar on top
// (Profil is a tab).
definePageMeta({ layout: 'tabs' })
useHead({ title: shell.tabs.karte })
</script>

<template>
  <div>
    <ShellGate kind="karte">
      <MapScreen />
    </ShellGate>
  </div>
</template>
