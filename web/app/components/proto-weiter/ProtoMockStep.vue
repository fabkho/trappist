<script setup lang="ts">
import { GENRE_LABELS } from '~/copy/genres'

/**
 * A static, filled-in wizard step for the prototype phones: the real
 * components where they render without data (FieldLabel, AppChip, the ✦ list,
 * ErrorBanner), plain read-only markup where the real one needs a store.
 * Nothing here is sent anywhere.
 */
defineProps<{ step: number }>()

// Ten phones on one page: ids must not collide.
const uid = useId()
const name = ref('Anna Lindner')
const year = ref('1986')
const weekends = [
  { title: 'Kloster Arenshausen, Frühjahr 2024', on: true },
  { title: 'Wangerooge, Herbst 2024', on: true },
  { title: 'Harz, Frühjahr 2025', on: false },
]
const genres = Object.entries(GENRE_LABELS).slice(0, 7)
const top = [
  ['Die Wand', 'Marlen Haushofer'],
  ['Kairos', 'Jenny Erpenbeck'],
  ['Stoner', 'John Williams'],
]
</script>

<template>
  <div class="flex flex-col gap-md">
    <!-- 0 · Über dich -->
    <template v-if="step === 0">
      <TextField :id="`${uid}-name`" v-model="name" label="Name" readonly tabindex="-1" />
      <TextField
        :id="`${uid}-year`"
        v-model="year"
        label="Geburtsjahr"
        hint="Damit bist du 40. Wir zeigen nur dein Alter, nie das Jahr."
        readonly
        tabindex="-1"
      />
      <div class="flex flex-col gap-xs">
        <FieldLabel>Wohnort</FieldLabel>
        <div
          class="flex h-(--size-field) items-center justify-between rounded-md border-(length:--stroke-hairline) border-outline bg-surface-lowest pl-input-h"
        >
          <span class="text-body text-ink">Freiburg im Breisgau</span>
          <span class="px-md text-label font-medium text-accent">Ändern</span>
        </div>
        <p class="text-caption text-ink-faint">
          Wir speichern nur den Ort und setzen deinen Punkt auf der Karte ein Stück daneben.
        </p>
      </div>
    </template>

    <!-- 1 · Dein Foto -->
    <template v-else-if="step === 1">
      <div class="flex flex-col items-center gap-md pt-sm">
        <span
          class="flex size-(--size-avatar-xl) items-center justify-center rounded-pill bg-avatar3 font-serif text-title text-ink"
        >
          AL
        </span>
        <span
          class="inline-flex h-(--size-button) items-center rounded-pill bg-surface-low px-lg text-label font-medium text-ink"
        >
          Foto wählen
        </span>
        <p class="text-center text-body text-ink-muted">
          Bis dahin stehen deine Initialen für dich. Das reicht auch, wenn du lieber ohne Bild dabei
          bist.
        </p>
      </div>
    </template>

    <!-- 2 · Wochenenden und Genre -->
    <template v-else-if="step === 2">
      <section class="flex flex-col gap-sm">
        <FieldLabel>Wochenenden</FieldLabel>
        <div class="flex flex-wrap gap-sm">
          <AppChip v-for="weekend in weekends" :key="weekend.title" :selected="weekend.on">
            {{ weekend.title }}
          </AppChip>
        </div>
      </section>
      <section class="mt-sm flex flex-col gap-sm">
        <FieldLabel>Lieblingsgenre</FieldLabel>
        <div class="flex flex-wrap gap-sm">
          <AppChip v-for="[key, label] in genres" :key="key" :selected="key === 'klassiker'">
            {{ label }}
          </AppChip>
        </div>
      </section>
    </template>

    <!-- 3 · Deine Top 3, 4 · Nicht meins -->
    <template v-else-if="step === 3 || step === 4">
      <FieldLabel>{{ step === 3 ? 'Lieblingsbücher' : 'Nicht meins' }}</FieldLabel>
      <div class="-mt-sm flex flex-col gap-sm">
        <div
          v-for="([title, author], index) in step === 3 ? top : [['Der Alchimist', 'Paulo Coelho']]"
          :key="index"
          class="overflow-hidden rounded-md border-(length:--stroke-hairline) border-outline bg-surface-lowest"
        >
          <p class="flex h-(--size-field) items-center px-input-h text-body text-ink">{{ title }}</p>
          <p
            class="flex h-(--size-field) items-center border-t-(length:--stroke-hairline) border-outline/50 px-input-h text-label text-ink"
          >
            {{ author }}
          </p>
        </div>
      </div>
    </template>

    <!-- 5 · Über mich -->
    <template v-else>
      <FieldLabel>Über mich</FieldLabel>
      <p
        class="-mt-sm min-h-40 rounded-md border-(length:--stroke-hairline) border-outline bg-surface-lowest px-input-h py-input-v text-body text-ink"
      >
        Ich lese abends auf dem Balkon, am liebsten Bücher, die mich ein paar Tage nicht loslassen.
        Gerade: alles von Annie Ernaux.
      </p>
      <p class="-mt-sm text-right text-caption text-ink-faint tabular-nums">118/600</p>
    </template>
  </div>
</template>
