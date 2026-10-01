<script setup lang="ts">
import { byId } from '~/components/proto/data'
import MemberSheet from './MemberSheet.vue'

/**
 * Clara, tapped on the map — the sheet at its large detent. Her "Über mich" is
 * cut to its first sentence so the whole profile stands without scrolling; in
 * the app the middle part scrolls and the bio may run to 300 characters.
 *
 * `connect` is the state of the pinned action at the bottom: the registry shows
 * the same sheet once per state instead of a board of specimen buttons.
 */
withDefaults(
  defineProps<{ connect?: 'verbinden' | 'angefragt' | 'eingehend' | 'verbunden' }>(),
  { connect: 'verbinden' },
)

const member = {
  ...byId('clara'),
  about: 'Immer auf der Suche nach Büchern, die mich wochenlang nicht loslassen.',
}
</script>

<template>
  <MemberSheet :member="member" :connect="connect" />
</template>
