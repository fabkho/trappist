<script setup lang="ts">
import { shell } from '~/copy/shell'

// Karte (SPEC.md §4.3): the locked state for an unfinished profile (ShellGate),
// the map for a finished one.
definePageMeta({ layout: 'tabs', pageTransition: { name: 'tab', mode: 'out-in' } })
useHead({ title: shell.tabs.karte })
</script>

<template>
  <div>
    <ShellGate kind="karte">
      <MapScreen />
    </ShellGate>
  </div>
</template>
