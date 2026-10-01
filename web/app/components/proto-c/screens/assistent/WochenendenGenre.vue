<script setup lang="ts">
import { genres, weekends } from '~/components/proto/data'
import Button from '../../kit/Button.vue'
import Chip from '../../kit/Chip.vue'
import Overline from '../../kit/Overline.vue'
import WizardShell from './WizardShell.vue'

/**
 * Fields #3 and #5 — both are taps, so they share a screen. Drawn in the state
 * that has to work: the genre is picked, no weekend is, so the group carries the
 * error sentence and "Weiter" stays shut (SPEC.md §4.2, at least one weekend).
 *
 * Four of the eight active weekends of `supabase/seed.sql` and five of the
 * genres fit without scrolling; in the app both lists scroll on.
 */
const shown = weekends.slice(0, 4)
const shownGenres = genres.slice(0, 5)

const WEEKEND_ERROR = 'Wähle mindestens ein Wochenende aus.'
</script>

<template>
  <WizardShell
    :step="5"
    title="Wochenenden und Genre"
    lead="Wo wir uns schon begegnet sein könnten, und was du am liebsten liest."
  >

    <div class="flex flex-col gap-lg">
      <section>
        <Overline kind="field">Wochenenden</Overline>
        <div class="mt-sm flex flex-wrap gap-sm">
          <Chip v-for="weekend in shown" :key="weekend">{{ weekend }}</Chip>
        </div>
        <p class="mt-sm text-caption text-error">{{ WEEKEND_ERROR }}</p>
      </section>

      <section>
        <Overline kind="field">Lieblingsgenre</Overline>
        <div class="mt-sm flex flex-wrap gap-sm">
          <Chip v-for="genre in shownGenres" :key="genre" :selected="genre === 'Literarische Fiktion'">{{
            genre
          }}</Chip>
        </div>
      </section>
    </div>

    <template #footer>
      <Button tone="primary" disabled>Weiter</Button>
      <Button tone="tertiary" class="mt-[6px]">Zurück</Button>
    </template>
  </WizardShell>
</template>
