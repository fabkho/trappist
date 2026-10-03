<script setup lang="ts">
import OScreen from '../../kit/OScreen.vue'
import OTabBar from '../../kit/OTabBar.vue'
import { TAB_NAMES } from '../../-variant'

/**
 * The tab bar on its own, for the decision: a member's three items, Nina's four,
 * and the fourth item under each proposed name. Same in all three variants.
 */
const why: Record<string, string> = {
  Orga: 'Kurz, so sagen es alle schon („die Orga“). Passt zum Absender „Orga“ in der Inbox. Vorschlag.',
  Kreis: 'Warm, meint den ganzen Kreis. Klingt aber nach etwas für alle, nicht nach Verwaltung.',
  Verwalten: 'Eindeutig, aber ein Verb unter drei Nomen und zu lang für die Leiste.',
}
</script>

<template>
  <OScreen :tab="null">
    <header class="pb-md">
      <h1 class="font-serif text-display font-medium tracking-display text-ink italic">Tab-Leiste</h1>
      <p class="mt-xs text-label text-ink-muted">Der vierte Tab erscheint nur bei der Orga.</p>
    </header>

    <div class="flex flex-col gap-lg">
      <section class="flex flex-col gap-sm">
        <p class="text-caption font-semibold text-ink-muted">Mitglied</p>
        <OTabBar inline active="karte" :admin="false" />
        <p class="text-caption text-ink-faint">Unverändert: Karte · Inbox · Profil.</p>
      </section>

      <section class="flex flex-col gap-sm">
        <p class="text-caption font-semibold text-ink-muted">Nina und Helena</p>
        <OTabBar inline active="orga" />
        <p class="text-caption text-ink-faint">Der Punkt zeigt offene Meldungen, wie der Punkt an der Inbox ungelesene Nachrichten.</p>
      </section>

      <section class="flex flex-col gap-md">
        <p class="text-caption font-semibold text-ink-muted">Wie heißt der Tab?</p>
        <div v-for="name in TAB_NAMES" :key="name" class="flex flex-col gap-sm">
          <OTabBar inline active="karte" :label="name" :dot="false" />
          <p class="text-caption text-ink-muted"><span class="font-semibold text-ink">{{ name }}</span> · {{ why[name] }}</p>
        </div>
      </section>
    </div>
  </OScreen>
</template>
