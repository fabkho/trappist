<script setup lang="ts">
import { orgaContent as copy } from '~/copy/orga-content'

// Neues Wochenende (SPEC.md §4.6, #24; layout C, docs/design-sketches/orga): the
// large title over the form (ContentWeekendForm, one ink button at its foot);
// once saved, the new weekend opens in place of this screen (back leads to the
// list, not to an empty form).
definePageMeta({ layout: 'tabs' })
useHead({ title: copy.weekends.newTitle })

const saved = (id: string) => navigateTo(`/orga/wochenenden/${id}`, { replace: true })
</script>

<template>
  <div data-testid="weekendNew.screen">
    <OrgaCoreScreen :title="copy.weekends.newTitle" back-to="/orga/wochenenden" :back-label="copy.weekends.title">
      <OrgaContentWeekendForm @saved="saved" />
    </OrgaCoreScreen>
  </div>
</template>
