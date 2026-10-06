<script setup lang="ts">
// Libellus' switch row (`components/ui/SwitchRow.vue`): a setting that is on or off, as a row in
// a CRowGroup — the label (and an icon), the switch at the right. The whole row is the control
// (`role=switch`, 48 px high), as Libellus' Dark mode row. `testid` goes on the row.
import type { CIconName } from './CIcon.vue'
import CRow from './CRow.vue'
import CSwitch from './CSwitch.vue'

const model = defineModel<boolean>({ required: true })
defineProps<{ label: string; icon?: CIconName; testid?: string }>()
</script>

<template>
  <CRow as="button" role="switch" :aria-checked="model" :icon="icon" :label="label" :data-testid="testid" @click="model = !model">
    <CSwitch :on="model" />
  </CRow>
</template>
