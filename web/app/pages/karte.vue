<script setup lang="ts">
import { shell } from '~/copy/shell'

definePageMeta({ layout: 'tabs', pageTransition: { name: 'tab', mode: 'out-in' } })
useHead({ title: shell.tabs.karte })
</script>

<template>
  <div>
    <ShellGate kind="karte">
      <h1 class="sr-only">{{ shell.tabs.karte }}</h1>
      <!-- The map arrives with its own issue; until then a calm placeholder. -->
      <ShellEmptyState icon="map" :title="shell.karte.title" :text="shell.karte.text" data-testid="karte.placeholder" />
    </ShellGate>
  </div>
</template>
