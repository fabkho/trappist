<script setup lang="ts">
import { shell } from '~/copy/shell'
import type { ProfileGap } from '~/components/shell/missing'

/**
 * „Profil vervollständigen“: the calm card on her own Mein Profil while a photo, her genres, her
 * Lieblingsbücher or her words are still missing (`profileGaps`, components/shell/missing.ts). It says
 * what is missing and takes her back into the wizard at the first of those steps. Nothing here is
 * required, so it is a card in the page and never a banner, a badge or a lock; it goes away by itself
 * once nothing is left. Only ever drawn on her own profile (the member sheet does not know it).
 */
const props = defineProps<{ gaps: ProfileGap[] }>()

const first = computed(() => props.gaps[0])
const sentence = computed(() => shell.profile.complete.missing(props.gaps.map((gap) => gap.label)))
</script>

<template>
  <section
    v-if="first"
    class="flex flex-col items-start gap-ms rounded-lg bg-surface-raised p-inset shadow-raised edge-faint"
    aria-labelledby="profile-complete-title"
    data-testid="profile.completion"
  >
    <div class="flex flex-col gap-xxs">
      <h2 id="profile-complete-title" class="book-title text-callout">{{ shell.profile.complete.title }}</h2>
      <p class="text-subhead text-ink-muted" data-testid="profile.completionMissing">{{ sentence }}</p>
    </div>
    <UiButton
      tone="secondary"
      size="md"
      data-testid="profile.completionAction"
      @click="navigateTo(`/profil/assistent/${first.step}`)"
    >
      {{ shell.profile.complete.action }}
    </UiButton>
  </section>
</template>
