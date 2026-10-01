<script setup lang="ts">
import { computed } from 'vue'
import Icon from '~/components/proto/Icon.vue'
import Pinstripes from '~/components/proto/Pinstripes.vue'
import { threads } from '~/components/proto/data'
import { me } from '../../data'
import Avatar from '../../kit/Avatar.vue'
import Card from '../../kit/Card.vue'
import TabBar from '../../kit/TabBar.vue'
import { useVariantClasses } from '../../variants'
import ProfileBody from './ProfileBody.vue'

/**
 * Mein Profil (SPEC.md §4.5), the three alternatives V4 is choosing between —
 * same content, same screen, a different amount of containment:
 *
 * - **A Offen** — no boxes at all. The head sits on the surface, the sections
 *   are held apart by hairlines and whitespace, Einstellungen is the last row.
 * - **B Eine Karte** — the head on the surface, everything else in one
 *   inset-grouped card; Einstellungen is its own small group below it.
 * - **C Kopf und Zahlen** — the centred head of the profile sheet, one row of
 *   summary tiles, and open sections under it. The tiles are the only boxes.
 *
 * The body itself lives in `ProfileBody.vue`, so whichever layout wins can be
 * handed to the profile sheet without being rewritten.
 */
withDefaults(defineProps<{ layout?: 'offen' | 'karte' | 'kopf' }>(), { layout: 'offen' })

const { heading, motifs } = useVariantClasses()

/** C's tiles: two counts and the genre, in the Inbox's tile shape. */
const stats = computed(() => [
  { value: String(me.weekends.length), label: 'Wochenenden', big: true },
  { value: String(threads.length), label: 'Verbindungen', big: true },
  { value: me.genre, label: 'Lieblingsgenre' },
])

const hairline = computed(() =>
  motifs.value.dashed ? 'border-t border-dashed border-outline' : 'border-t-[0.5px] border-outline/50',
)

const pill = computed(() =>
  motifs.value.outlinedChips ? 'border border-outline bg-surface-lowest' : 'bg-surface-low',
)
</script>

<template>
  <div class="relative h-full overflow-hidden bg-surface">
    <Pinstripes v-if="motifs.pinstripes" :height="52" />

    <div class="relative flex h-full flex-col overflow-hidden px-[20px] pb-[100px]">
      <!-- A: eine Zeile, der Knopf als blanker Text — kein Kasten auf dem Schirm. -->
      <header v-if="layout === 'offen'" class="flex items-center gap-md pt-[60px] pb-[18px]">
        <Avatar :member="me" size="lg" />
        <div class="min-w-0 flex-1">
          <h1 class="truncate text-title font-medium text-ink" :class="heading">{{ me.name }}</h1>
          <p class="mt-[1px] text-label tabular-nums text-ink-muted">{{ me.age }} · {{ me.city }}</p>
        </div>
        <button
          type="button"
          class="-mr-[6px] flex h-11 shrink-0 items-center gap-[6px] px-[6px] text-label font-medium text-accent"
        >
          <Icon name="pencil" :size="16" />
          Bearbeiten
        </button>
      </header>

      <!-- B: der Kopf steht frei auf der Fläche, die eine Karte darunter trägt alles. -->
      <header v-else-if="layout === 'karte'" class="flex items-start gap-md pt-[56px] pb-[16px]">
        <Avatar class="mt-[3px]" :member="me" size="lg" />
        <div class="min-w-0 flex-1">
          <h1 class="truncate text-title font-medium text-ink" :class="heading">{{ me.name }}</h1>
          <p class="mt-[1px] text-label tabular-nums text-ink-muted">{{ me.age }} · {{ me.city }}</p>
          <button
            type="button"
            class="mt-sm flex h-[34px] items-center gap-[6px] rounded-pill px-[13px] text-label font-medium text-ink"
            :class="pill"
          >
            <Icon name="pencil" :size="15" />
            Bearbeiten
          </button>
        </div>
      </header>

      <!-- C: der mittige Kopf des Profil-Sheets. -->
      <header v-else class="flex flex-col items-center pt-[42px] pb-[14px] text-center">
        <Avatar :member="me" size="xl" />
        <h1 class="mt-sm text-title font-medium text-ink" :class="heading">{{ me.name }}</h1>
        <p class="mt-[2px] text-label tabular-nums text-ink-muted">{{ me.age }} · {{ me.city }}</p>
        <button
          type="button"
          class="mt-[10px] flex h-[34px] items-center gap-[6px] rounded-pill px-[14px] text-label font-medium text-ink"
          :class="pill"
        >
          <Icon name="pencil" :size="15" />
          Bearbeiten
        </button>
      </header>

      <ProfileBody :member="me" :layout="layout" :stats="stats" />

      <!-- Einstellungen: in B eine eigene kleine Gruppe, sonst die letzte Zeile unten. -->
      <Card v-if="layout === 'karte'" flush class="mt-[12px] overflow-hidden">
        <div class="flex min-h-[52px] items-center gap-md px-card py-sm">
          <span class="text-ink-muted"><Icon name="gear" :size="20" /></span>
          <span class="flex-1 text-body text-ink">Einstellungen</span>
          <span class="text-ink-faint"><Icon name="chevronRight" :size="18" /></span>
        </div>
      </Card>

      <div v-else class="mt-auto flex min-h-[54px] items-center gap-md pt-[2px]" :class="hairline">
        <span class="text-ink-muted"><Icon name="gear" :size="20" /></span>
        <span class="flex-1 text-body text-ink">Einstellungen</span>
        <span class="text-ink-faint"><Icon name="chevronRight" :size="18" /></span>
      </div>
    </div>

    <TabBar active="profil" unread />
  </div>
</template>
