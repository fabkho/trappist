<script setup lang="ts">
import IconB from '../IconB.vue'
import './magazin.css'

/** Schwebende Tab-Leiste, aber beschriftet wie eine Rubrikenzeile. */
defineProps<{ active: 'karte' | 'inbox' | 'profil' }>()

const tabs = [
  { key: 'karte', label: 'Karte', icon: 'map' },
  { key: 'inbox', label: 'Inbox', icon: 'mail' },
  { key: 'profil', label: 'Profil', icon: 'person' },
] as const
</script>

<template>
  <nav class="mg-tabbar mg-float">
    <button v-for="tab in tabs" :key="tab.key" type="button" class="mg-tab" :class="{ 'mg-tab--on': active === tab.key }">
      <IconB :name="tab.icon" :size="21" :stroke="active === tab.key ? 1.7 : 1.4" />
      <span>{{ tab.label }}</span>
      <span v-if="tab.key === 'inbox' && active !== 'inbox'" class="mg-tab__dot" />
    </button>
  </nav>
</template>
