<script setup lang="ts">
// Design language C: not built yet, so the original stands in (in Libellus' palette).
import Original from '~/pages/profil/einstellungen/index.vue'
</script>

<template>
  <Original v-bind="$attrs">
    <template v-for="(_, name) in $slots" #[name]="scope"><slot :name="name" v-bind="scope ?? {}" /></template>
  </Original>
</template>
