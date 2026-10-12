<script setup lang="ts">
import { editLink, rowOfSection } from '~/data/profileEdit'

/**
 * Old address of a section of Profil bearbeiten (`/profil/bearbeiten/top`, from before it became one page of
 * rows): it leads to the page and opens the sheet of that section's first row. An unknown section just leads
 * to the page.
 */
definePageMeta({
  layout: false,
  middleware: [(to) => navigateTo(editLink(rowOfSection(to.params.section) ?? undefined), { replace: true })],
})
</script>

<template>
  <div />
</template>
