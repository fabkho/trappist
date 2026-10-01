<script setup lang="ts">
import Avatar from './Avatar.vue'
import Chip from './Chip.vue'
import Icon from './Icon.vue'
import TabBar from './TabBar.vue'
import { me } from './data'

// Eigenes Profil: Gesicht zuerst, dann die Inhalte, zuletzt die Verwaltung.
defineProps<{ tabBar: string }>()

const settings = [
  { icon: 'bell', label: 'Benachrichtigungen', value: 'An' },
  { icon: 'shield', label: 'Sichtbarkeit', value: 'Nur Mitglieder' },
  { icon: 'gear', label: 'Einstellungen', value: '' },
] as const
</script>

<template>
  <div class="relative h-full overflow-hidden bg-surface">
    <div class="h-full overflow-y-auto px-[20px] pb-[120px]">
      <header class="flex flex-col items-center pt-[70px] text-center">
        <Avatar :member="me" :size="96" />
        <h1 class="mt-md font-serif text-title font-medium text-ink">{{ me.name }}</h1>
        <p class="mt-[2px] text-label tabular-nums text-ink-muted">{{ me.age }} · {{ me.city }}</p>
        <button
          type="button"
          class="mt-md flex h-11 items-center gap-sm rounded-pill bg-surface-low px-lg text-label font-medium text-ink"
        >
          <Icon name="pencil" :size="18" />
          Bearbeiten
        </button>
      </header>

      <div class="mt-lg grid grid-cols-2 gap-sm">
        <div class="rounded-lg border-[0.5px] border-outline/40 bg-surface-lowest p-card text-center shadow-card">
          <p class="font-serif text-title tabular-nums text-ink">2</p>
          <p class="mt-[2px] text-overline font-semibold tracking-overline text-ink-faint uppercase">Wochenenden</p>
        </div>
        <div class="rounded-lg border-[0.5px] border-outline/40 bg-surface-lowest p-card text-center shadow-card">
          <p class="font-serif text-title tabular-nums text-ink">5</p>
          <p class="mt-[2px] text-overline font-semibold tracking-overline text-ink-faint uppercase">Verbindungen</p>
        </div>
      </div>

      <section class="mt-lg">
        <p class="text-overline font-semibold tracking-overline text-ink-faint uppercase">Lieblingsgenre</p>
        <div class="mt-sm flex flex-wrap gap-sm">
          <Chip selected>{{ me.genre }}</Chip>
          <Chip>Lyrik</Chip>
        </div>
      </section>

      <section class="mt-lg">
        <p class="text-overline font-semibold tracking-overline text-ink-faint uppercase">Top 3</p>
        <ol class="mt-sm">
          <li
            v-for="(book, i) in me.top3"
            :key="book.title"
            class="flex min-h-[44px] items-start gap-md border-b-[0.5px] border-outline/50 py-[10px] last:border-0"
          >
            <span class="text-caption leading-[24px] tabular-nums text-ink-faint">{{ i + 1 }}</span>
            <span class="text-body text-ink"
              >{{ book.title }} <span class="text-ink-muted">— {{ book.author }}</span></span
            >
          </li>
        </ol>
      </section>

      <section class="mt-lg">
        <p class="text-overline font-semibold tracking-overline text-ink-faint uppercase">Über mich</p>
        <p class="mt-[6px] text-body text-ink">{{ me.about }}</p>
      </section>

      <section class="mt-lg overflow-hidden rounded-lg border-[0.5px] border-outline/40 bg-surface-lowest shadow-card">
        <div
          v-for="row in settings"
          :key="row.label"
          class="flex min-h-[56px] items-center gap-md border-b-[1px] border-surface-low px-card py-sm last:border-0"
        >
          <span class="text-ink-muted"><Icon :name="row.icon" :size="22" /></span>
          <span class="flex-1 text-body text-ink">{{ row.label }}</span>
          <span v-if="row.value" class="text-label text-ink-faint">{{ row.value }}</span>
          <span class="text-ink-faint"><Icon name="chevronRight" :size="18" /></span>
        </div>
      </section>

      <button type="button" class="mt-lg h-11 w-full text-label font-medium text-error">Abmelden</button>
    </div>

    <TabBar :variant="tabBar" active="profil" unread />
  </div>
</template>
