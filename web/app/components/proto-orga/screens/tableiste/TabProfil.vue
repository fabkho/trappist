<script setup lang="ts">
import OScreen from '../../kit/OScreen.vue'
import OIcon from '../../kit/OIcon.vue'
import { memberById, weekendById } from '../../-data'

/**
 * "Mein Profil" exactly as it is today, once for Nina and once for a member: the
 * only difference is the tab bar. Nina's has the fourth tab (with the dot while a
 * report is open); every other member's keeps its three items.
 */
const props = withDefaults(defineProps<{ admin?: boolean }>(), { admin: true })

const m = computed(() => memberById(props.admin ? 'm00' : 'm01'))
</script>

<template>
  <OScreen tab="profil" :admin="admin">
    <h1 class="sr-only">Profil</h1>
    <div class="flex flex-col gap-sm">
      <ProfileHead :member-id="m.id" :name="m.name" :photo="m.photo ?? null" :meta="`${m.age} · ${m.city}`" edit-to="/prototype/orga" />
      <ProfileBody
        layout="kacheln"
        :weekends="m.weekends.map((id) => weekendById(id).title)"
        :genres="m.genres"
        :hate="m.hate"
        :top="m.top"
        :about="m.about"
      />
      <AppTile flush>
        <span class="flex min-h-(--size-row-min) items-center gap-md px-card">
          <span class="text-ink-muted"><OIcon name="gear" /></span>
          <span class="flex-1 text-body text-ink">Einstellungen</span>
          <span class="text-ink-faint"><OIcon name="chevronRight" size="sm" /></span>
        </span>
      </AppTile>
    </div>
  </OScreen>
</template>
