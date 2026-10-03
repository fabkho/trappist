<script setup lang="ts">
import { orgaContent as copy } from '~/copy/orga-content'
import ContentWeekendForm from '~/components/orga/content/ContentWeekendForm.vue'

// Neues Wochenende (SPEC.md §4.6, #24): the form; once saved, the new weekend
// opens in place of this screen (back leads to the list, not to an empty form).
definePageMeta({ layout: 'tabs', pageTransition: { name: 'push', mode: 'out-in' } })
useHead({ title: copy.weekends.newTitle })

const saved = (id: string) => navigateTo(`/orga/wochenenden/${id}`, { replace: true })
</script>

<template>
  <div data-testid="weekendNew.screen">
    <ShellNavBar :title="copy.weekends.newTitle" back-to="/orga/wochenenden" :back-label="copy.weekends.title" />
    <ContentWeekendForm @saved="saved" />
  </div>
</template>
