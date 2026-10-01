<script setup lang="ts">
import { byId } from '~/components/proto/data'
import MemberSheet from './MemberSheet.vue'

/**
 * Clara, tapped on the map — the sheet at its large detent. Her "Über mich" is
 * cut to its first sentence so the whole profile stands without scrolling; in
 * the app the middle part scrolls and the bio may run to 300 characters.
 */
const member = {
  ...byId('clara'),
  about: 'Immer auf der Suche nach Büchern, die mich wochenlang nicht loslassen.',
}
</script>

<template>
  <MemberSheet :member="member" />
</template>
