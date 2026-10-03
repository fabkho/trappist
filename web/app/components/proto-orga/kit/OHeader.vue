<script setup lang="ts">
import ONav from './ONav.vue'
import OSegments from './OSegments.vue'
import { useTab, useVariant, type SegmentKey } from '../-variant'

/**
 * The head of a section's first screen, which is where the variants' navigation
 * differs most:
 * - A and C push each section from the overview: an inline title and a back chevron.
 * - B keeps every section on the root of the tab: the large tab title and the
 *   segment strip with this section active.
 * The overview itself is a root screen in all three.
 */
const props = defineProps<{ title: string; section?: SegmentKey; sub?: string; noReports?: boolean }>()

const v = useVariant()
const tab = useTab()

const root = computed(() => props.section === 'uebersicht' || (v.value === 'B' && props.section))
</script>

<template>
  <template v-if="root">
    <ONav :title="tab.label" :sub="sub">
      <template #action><slot name="action" /></template>
    </ONav>
    <OSegments v-if="v === 'B' && section" :active="section" :no-reports="noReports" />
  </template>
  <ONav v-else :title="title" back>
    <template #action><slot name="action" /></template>
  </ONav>
</template>
