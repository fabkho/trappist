<script setup lang="ts">
import { shell } from '~/copy/shell'
import { useProfileStore } from '~/stores/profile'
import { missingParts } from './missing'

// SPEC.md §4.1 U5, the profile gate. Karte and Friends stay reachable but say they
// are closed: the lamp over the empty shelf (UiEmptyState), what is missing, and the
// way back into the wizard. Nothing is drawn behind it, so nothing of who is there shows.
const props = defineProps<{ kind: 'karte' | 'inbox' }>()

const profile = useProfileStore()
const copy = computed(() => shell.locked[props.kind])
const missing = computed(() => shell.missing.sentence(missingParts(profile.profile)))
</script>

<template>
  <!-- Friends has its head (date, greeting) above the gate, so its lamp is the small one. -->
  <section :class="kind === 'karte' ? 'bar-top pt-xl' : 'pt-lg'" :aria-label="copy.title" :data-testid="`locked.${kind}`">
    <UiEmptyState screen="locked" :compact="kind === 'inbox'" :title="copy.title" :text="copy.text">
      <p class="-mt-ml mb-lg text-subhead text-ink-muted" data-testid="locked.missing">{{ missing }}</p>
      <UiButton data-testid="locked.finish" @click="navigateTo('/profil/assistent')">{{ shell.locked.finish }}</UiButton>
    </UiEmptyState>
  </section>
</template>
