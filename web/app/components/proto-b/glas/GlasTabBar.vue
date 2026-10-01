<script setup lang="ts">
import IconB from '../IconB.vue'
import './glas.css'

defineProps<{ active: 'karte' | 'inbox' | 'profil' }>()

const tabs = [
  { key: 'karte', label: 'Karte', icon: 'map' },
  { key: 'inbox', label: 'Inbox', icon: 'inbox' },
  { key: 'profil', label: 'Profil', icon: 'person' },
] as const
</script>

<template>
  <nav class="gl-tabbar gl-glass">
    <button v-for="tab in tabs" :key="tab.key" type="button" class="gl-tab" :class="{ 'gl-tab--on': active === tab.key }">
      <span v-if="active === tab.key" class="gl-lens" />
      <span class="gl-tab__inner">
        <IconB :name="tab.icon" :size="24" :stroke="active === tab.key ? 1.9 : 1.6" />
        <span>{{ tab.label }}</span>
        <span v-if="tab.key === 'inbox' && active !== 'inbox'" class="gl-tab__dot" />
      </span>
    </button>
  </nav>
</template>

<style scoped>
.gl-tab__inner {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
}

.gl-tab__dot {
  top: -1px;
  right: -11px;
}
</style>
