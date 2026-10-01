<script setup lang="ts">
import Avatar from './Avatar.vue'
import Bow from './Bow.vue'
import Callout from './Callout.vue'
import Chip from './Chip.vue'
import Icon from './Icon.vue'
import Overline from './Overline.vue'
import Pinstripes from './Pinstripes.vue'
import Sparkle from './Sparkle.vue'
import TabBar from './TabBar.vue'
import { me } from './data'
import { useStilClasses } from './stil'

// Eigenes Profil: Gesicht zuerst, dann die Inhalte, zuletzt die Verwaltung.
defineProps<{ tabBar: string }>()

const { brief, card, heading } = useStilClasses()

const settings = [
  { icon: 'bell', label: 'Benachrichtigungen', value: 'An' },
  { icon: 'shield', label: 'Sichtbarkeit', value: 'Nur Mitglieder' },
  { icon: 'gear', label: 'Einstellungen', value: '' },
] as const
</script>

<template>
  <div class="relative h-full overflow-hidden bg-surface">
    <!-- Briefpapier: Nadelstreifen als Briefkopf hinter der oberen Kante. -->
    <Pinstripes v-if="brief" :height="58" />

    <div class="relative h-full overflow-y-auto px-[20px] pb-[120px]">
      <header class="flex flex-col items-center pt-[70px] text-center">
        <Avatar :member="me" :size="96" />
        <Bow v-if="brief" :size="26" class="mt-md" />
        <h1 class="text-title font-medium text-ink" :class="[heading, brief ? 'mt-[4px]' : 'mt-md']">
          {{ me.name }}
        </h1>
        <p class="mt-[2px] text-label tabular-nums text-ink-muted">{{ me.age }} · {{ me.city }}</p>
        <button
          type="button"
          class="mt-md flex h-11 items-center gap-sm rounded-pill px-lg text-label font-medium text-ink"
          :class="brief ? 'border border-outline bg-surface-lowest' : 'bg-surface-low'"
        >
          <Icon name="pencil" :size="18" />
          Bearbeiten
        </button>
      </header>

      <div class="mt-lg grid grid-cols-2 gap-sm">
        <div class="p-card text-center" :class="card">
          <p
            class="text-title tabular-nums"
            :class="brief ? 'font-sans font-semibold text-accent' : 'font-serif text-ink'"
          >
            2
          </p>
          <p
            class="mt-[2px] text-overline font-semibold tracking-overline uppercase"
            :class="brief ? 'text-ink-muted' : 'text-ink-faint'"
          >
            Wochenenden
          </p>
        </div>
        <div class="p-card text-center" :class="card">
          <p
            class="text-title tabular-nums"
            :class="brief ? 'font-sans font-semibold text-accent' : 'font-serif text-ink'"
          >
            5
          </p>
          <p
            class="mt-[2px] text-overline font-semibold tracking-overline uppercase"
            :class="brief ? 'text-ink-muted' : 'text-ink-faint'"
          >
            Verbindungen
          </p>
        </div>
      </div>

      <section class="mt-lg">
        <Overline>Lieblingsgenre</Overline>
        <div class="mt-sm flex flex-wrap gap-sm">
          <Chip selected>{{ me.genre }}</Chip>
          <Chip>Lyrik</Chip>
        </div>
      </section>

      <section class="mt-lg">
        <Overline>Top 3</Overline>
        <ol class="mt-sm">
          <li
            v-for="(book, i) in me.top3"
            :key="book.title"
            class="flex items-start gap-md"
            :class="
              brief ? 'py-[5px]' : 'min-h-[44px] border-b-[0.5px] border-outline/50 py-[10px] last:border-0'
            "
          >
            <Sparkle v-if="brief" class="mt-[9px] shrink-0 text-ink-faint" />
            <span v-else class="text-caption leading-[24px] tabular-nums text-ink-faint">{{ i + 1 }}</span>
            <span class="text-body text-ink" :class="brief ? 'font-serif leading-[26px]' : ''"
              ><span :class="brief ? 'font-semibold text-accent' : ''">{{ book.title }}</span
              ><span class="text-ink-muted"> — {{ book.author }}</span></span
            >
          </li>
        </ol>
      </section>

      <section class="mt-lg">
        <Overline>Über mich</Overline>
        <Callout class="mt-[10px] block">{{ me.about }}</Callout>
      </section>

      <section class="mt-lg overflow-hidden" :class="card">
        <div
          v-for="row in settings"
          :key="row.label"
          class="flex min-h-[56px] items-center gap-md px-card py-sm last:border-0"
          :class="brief ? 'border-b-[0.5px] border-outline/60' : 'border-b-[1px] border-surface-low'"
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
