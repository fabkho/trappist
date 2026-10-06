<script setup lang="ts">
// Libellus' grouped rows (`components/ui/RowGroup.vue`): a quiet fill with a hairline edge; the
// rows inside draw their own inset dividers (CRow.vue). Settings-like lists, the account rows.
withDefaults(defineProps<{ as?: 'div' | 'ul' }>(), { as: 'div' })
</script>

<template>
  <component :is="as" class="overflow-hidden rounded-md bg-fill edge-faint">
    <slot />
  </component>
</template>
