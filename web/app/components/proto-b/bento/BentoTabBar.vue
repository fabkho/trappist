<script setup lang="ts">
import IconB from '../IconB.vue'
import './bento.css'

/** Schwebende Tab-Leiste; die aktive Rubrik ist selbst eine kleine Kachel. */
defineProps<{ active: 'karte' | 'inbox' | 'profil' }>()

const tabs = [
  { key: 'karte', label: 'Karte', icon: 'map' },
  { key: 'inbox', label: 'Inbox', icon: 'inbox' },
  { key: 'profil', label: 'Profil', icon: 'person' },
] as const
</script>

<template>
  <nav class="bn-tabbar bn-float">
    <button v-for="tab in tabs" :key="tab.key" type="button" class="bn-tab" :class="{ 'bn-tab--on': active === tab.key }">
      <IconB :name="tab.icon" :size="22" :stroke="active === tab.key ? 1.9 : 1.6" />
      <span>{{ tab.label }}</span>
      <span v-if="tab.key === 'inbox' && active !== 'inbox'" class="bn-tab__dot" />
    </button>
  </nav>
</template>
