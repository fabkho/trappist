<script setup lang="ts">
import { byId } from '~/components/proto/data'
import MemberSheet from './MemberSheet.vue'

/**
 * Clara, tapped on the map — the sheet at its large detent. Her "Über mich" is
 * cut to its first sentence; in the app the bio may run to 300 characters, and the
 * middle part of the sheet scrolls under the pinned action either way.
 *
 * `connect` is the state of the pinned action at the bottom: the registry shows
 * the same sheet once per state instead of a board of specimen buttons.
 *
 * `layout` passes the build through: `auto` is the decision (V4 = Kacheln),
 * `offen` shows the documented alternative A in the sheet's context.
 */
withDefaults(
  defineProps<{
    connect?: 'verbinden' | 'angefragt' | 'eingehend' | 'verbunden'
    layout?: 'auto' | 'kacheln' | 'offen'
  }>(),
  { connect: 'verbinden', layout: 'auto' },
)

const member = {
  ...byId('clara'),
  about: 'Immer auf der Suche nach Büchern, die mich wochenlang nicht loslassen.',
}
</script>

<template>
  <MemberSheet :member="member" :connect="connect" :layout="layout" />
</template>
