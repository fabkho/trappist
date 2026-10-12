<script setup lang="ts">
import { profileEditCopy as copy } from '~/copy/profileEdit'
import { volumeWhen } from '~/copy/volumes'
import { useProfileStore } from '~/stores/profile'

/**
 * „Volumes“: hers, read-only (they come from invite codes and the Orga), as grouped rows; the host's is one
 * line (she is at every volume). Another volume's code is redeemed under „Einladungscode einlösen“.
 */
const profileStore = useProfileStore()
const me = computed(() => profileStore.profile)
const weekends = computed(() => me.value?.weekends ?? [])
const words = copy.sheets.weekends
</script>

<template>
  <div class="flex flex-col gap-md pt-xs pb-lg">
    <p v-if="me?.isHost" class="text-body text-ink-muted" data-testid="profileEdit.weekendsHost">{{ words.host }}</p>
    <template v-else-if="weekends.length">
      <UiRowGroup as="ul">
        <UiRow v-for="weekend in weekends" :key="weekend.id" as="div" icon="calendar" :label="volumeWhen(weekend.volume, weekend.startsOn)" role="listitem" data-testid="profileEdit.weekend" />
      </UiRowGroup>
      <p class="text-caption text-ink-muted">{{ words.source }}</p>
    </template>
    <p v-else class="text-body text-ink-muted" data-testid="profileEdit.weekendsNone">{{ words.none }}</p>
  </div>
</template>
