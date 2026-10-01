<script setup lang="ts">
import Icon from '~/components/proto/Icon.vue'
import { useVariantClasses } from '../../variants'
import Button from '../../kit/Button.vue'
import TextField from '../../kit/TextField.vue'
import WizardShell from './WizardShell.vue'

/**
 * Fields #1, #2 and #4 — the three short answers share one screen. The city is
 * a search, not a GPS fix (SPEC.md §4.2): you type, you pick a result, and only
 * the city is stored, jittered on the map by about two kilometres.
 */
const suggestions = [
  { city: 'Frankfurt am Main', region: 'Hessen' },
  { city: 'Frankfurt (Oder)', region: 'Brandenburg' },
  { city: 'Frankenthal (Pfalz)', region: 'Rheinland-Pfalz' },
]

const { card, motifs } = useVariantClasses()
</script>

<template>
  <WizardShell
    :step="2"
    title="Über dich"
    lead="Nur das Nötigste: wie du heißt, wie alt du bist und wo du wohnst."
  >
    <div class="flex flex-col gap-md">
      <TextField label="Name" value="Lena Sommer" />
      <TextField label="Alter" value="29" />

      <div class="flex flex-col gap-[6px]">
        <TextField label="Stadt" value="Frankfu" state="focus" />

        <!-- Die Treffer der Ortssuche, stadtgenau. -->
        <ul class="flex list-none flex-col p-0" :class="card">
          <li
            v-for="(entry, index) in suggestions"
            :key="entry.city"
            class="flex min-h-[52px] items-center gap-sm px-md"
            :class="
              index
                ? motifs.dashed
                  ? 'border-t border-dashed border-outline/70'
                  : 'border-t-[0.5px] border-outline/50'
                : ''
            "
          >
            <Icon name="locate" :size="18" :stroke="1.5" class="shrink-0 text-ink-faint" />
            <span class="min-w-0 flex-1 truncate text-body text-ink">{{ entry.city }}</span>
            <span class="shrink-0 text-caption text-ink-faint">{{ entry.region }}</span>
          </li>
        </ul>

        <p class="text-caption text-ink-faint">
          Wir speichern nur die Stadt, nie deinen genauen Ort.
        </p>
      </div>
    </div>

    <template #footer>
      <Button tone="primary">Weiter</Button>
      <Button tone="tertiary" class="mt-[6px]">Zurück</Button>
    </template>
  </WizardShell>
</template>
