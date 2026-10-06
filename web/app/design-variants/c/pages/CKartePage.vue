<script setup lang="ts">
import { shell } from '~/copy/shell'

// Karte in layout C: the map itself stays exactly what it is (`ShellGate` + `MapScreen`, its own
// canvas, its weekend chips, "Zu meinem Ort", the attribution and the faces that open a member's
// sheet), in Libellus' palette through the layout's tokens. There was a floating avatar over it
// (Libellus heads every tab with the member's face); the owner turned it down, it fought the
// weekend chips, and Profil is a tab again.
useHead({ title: shell.tabs.karte })
</script>

<template>
  <div class="c-karte">
    <ShellGate kind="karte">
      <MapScreen />
    </ShellGate>
  </div>
</template>
