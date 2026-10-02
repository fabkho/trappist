<script setup lang="ts">
import { computed } from 'vue'
import type { Member } from '~/components/proto/data'
import Callout from '../../kit/Callout.vue'
import Overline from '../../kit/Overline.vue'
import SparkleItem from '../../kit/SparkleItem.vue'
import SparkleList from '../../kit/SparkleList.vue'
import Tile from '../../kit/Tile.vue'
import { useVariantClasses } from '../../variants'

/**
 * The five parts of a profile — Wochenenden, Lieblingsgenre, Top 3, Nicht
 * meins, Über mich — in the layouts V4 was asked to choose between. The screen
 * above only brings the head and the chrome, so **"Mein Profil" and the profile
 * sheet share this one body**:
 *
 * - `kacheln` — **entschieden**: the Inbox's Bento tiles. Wochenenden with its
 *               count, Lieblingsgenre and Nicht meins side by side, Top 3,
 *               Über mich as the quote. Both screens render this.
 * - `offen`  — the documented alternative: no containers at all, hairlines and
 *              whitespace do the grouping. Pass `layout="offen"` to switch.
 * - `karte`  — verworfen: one inset-grouped card, rows separated by hairlines.
 * - `kopf`   — verworfen: a row of summary tiles (passed in as `stats`),
 *              everything below open.
 *
 * Labels, lists and the quote come from the kit, so every variant draws them in
 * its own language; the layout itself was V4's question.
 */
const props = withDefaults(
  defineProps<{
    member: Member
    layout?: 'kacheln' | 'offen' | 'karte' | 'kopf'
    /** Only read by `kopf`: the small tiles above the open sections. */
    stats?: { value: string; label: string; big?: boolean }[]
  }>(),
  { layout: 'kacheln', stats: () => [] },
)

const { card, heading, motifs, prose } = useVariantClasses()

/** The line between two open sections or two rows of the card. */
const hairline = computed(() =>
  motifs.value.dashed ? 'border-t border-dashed border-outline' : 'border-t-[0.5px] border-outline/50',
)

/** Where the variant tints the quote, the card's last row is tinted edge to edge. */
const tinted = computed(() => motifs.value.calloutBar !== 'none')

const nope = computed(() => props.member.nope)
</script>

<template>
  <!-- Kacheln — der gewählte Aufbau: die Bento-Kacheln der Inbox. -->
  <div v-if="layout === 'kacheln'" class="flex flex-col gap-sm">
    <!-- Wochenenden, mit der Zahl rechts wie die Gespräche in der Inbox -->
    <Tile flush class="px-[14px] py-[14px]">
      <div class="flex items-center gap-sm">
        <Overline class="min-w-0 flex-1">Wochenenden</Overline>
        <span class="shrink-0 text-caption tabular-nums text-ink-faint">{{ member.weekends.length }}</span>
      </div>
      <SparkleList class="mt-[6px]">
        <SparkleItem v-for="weekend in member.weekends" :key="weekend">{{ weekend }}</SparkleItem>
      </SparkleList>
    </Tile>

    <!-- Zwei kleine Kacheln nebeneinander -->
    <div class="grid grid-cols-2 gap-sm">
      <Tile flush class="px-[14px] py-[14px]">
        <Overline>Lieblingsgenre</Overline>
        <p class="mt-[6px] text-label text-ink">{{ member.genre }}</p>
      </Tile>

      <Tile flush class="px-[14px] py-[14px]">
        <Overline>Nicht meins</Overline>
        <p class="mt-[6px] text-label text-ink-muted">{{ nope }}</p>
      </Tile>
    </div>

    <!-- Top 3 -->
    <Tile flush class="px-[14px] py-[14px]">
      <Overline>Top 3</Overline>
      <SparkleList class="mt-[6px]">
        <SparkleItem v-for="(book, index) in member.top3" :key="book.title" :index="index + 1">
          <span class="text-ink">{{ book.title }}</span
          ><span class="text-ink-muted"> — {{ book.author }}</span>
        </SparkleItem>
      </SparkleList>
    </Tile>

    <!-- Über mich -->
    <Tile flush class="px-[14px] py-[14px]">
      <Overline>Über mich</Overline>
      <Callout class="mt-[6px] block" emphasis>{{ member.about }}</Callout>
    </Tile>
  </div>

  <!-- A — Offen: keine Kästen, nur Linien und Weißraum. -->
  <div v-else-if="layout === 'offen'" class="flex flex-col">
    <section class="pt-[2px] pb-[18px]">
      <Overline>Wochenenden</Overline>
      <SparkleList class="mt-[8px]">
        <SparkleItem v-for="weekend in member.weekends" :key="weekend">{{ weekend }}</SparkleItem>
      </SparkleList>
    </section>

    <section class="flex gap-md py-[18px]" :class="hairline">
      <div class="min-w-0 flex-1">
        <Overline>Lieblingsgenre</Overline>
        <p class="mt-[8px] text-body text-ink" :class="prose">{{ member.genre }}</p>
      </div>
      <div class="min-w-0 flex-1">
        <Overline>Nicht meins</Overline>
        <p class="mt-[8px] text-body text-ink-muted" :class="prose">{{ nope }}</p>
      </div>
    </section>

    <section class="py-[18px]" :class="hairline">
      <Overline>Top 3</Overline>
      <SparkleList class="mt-[8px]">
        <SparkleItem v-for="(book, index) in member.top3" :key="book.title" :index="index + 1">
          <span class="text-ink">{{ book.title }}</span
          ><span class="text-ink-muted"> — {{ book.author }}</span>
        </SparkleItem>
      </SparkleList>
    </section>

    <section class="pt-[18px] pb-[4px]" :class="hairline">
      <Overline>Über mich</Overline>
      <Callout class="mt-[8px] block" emphasis>{{ member.about }}</Callout>
    </section>
  </div>

  <!-- B — Eine Karte: ein Behälter, Zeilen durch Haarlinien getrennt. -->
  <div v-else-if="layout === 'karte'" class="overflow-hidden" :class="card">
    <div class="px-card py-[12px]">
      <div class="flex items-center gap-sm">
        <Overline class="min-w-0 flex-1">Wochenenden</Overline>
        <span class="shrink-0 text-caption tabular-nums text-ink-faint">{{ member.weekends.length }}</span>
      </div>
      <SparkleList class="mt-[6px]">
        <SparkleItem v-for="weekend in member.weekends" :key="weekend">{{ weekend }}</SparkleItem>
      </SparkleList>
    </div>

    <div class="flex items-center gap-md px-card py-[13px]" :class="hairline">
      <Overline class="min-w-0 flex-1">Lieblingsgenre</Overline>
      <span class="shrink-0 text-label text-ink">{{ member.genre }}</span>
    </div>

    <div class="px-card py-[12px]" :class="hairline">
      <Overline>Top 3</Overline>
      <SparkleList class="mt-[6px]">
        <SparkleItem v-for="(book, index) in member.top3" :key="book.title" :index="index + 1">
          <span class="text-ink">{{ book.title }}</span
          ><span class="text-ink-muted"> — {{ book.author }}</span>
        </SparkleItem>
      </SparkleList>
    </div>

    <div class="flex items-center gap-md px-card py-[13px]" :class="hairline">
      <Overline class="min-w-0 flex-1">Nicht meins</Overline>
      <span class="shrink-0 text-label text-ink-muted">{{ nope }}</span>
    </div>

    <!-- Über mich: die letzte Zeile, von Kante zu Kante getönt statt als Kasten im Kasten. -->
    <div v-if="tinted" class="flex" :class="hairline">
      <span class="w-[4px] shrink-0 bg-accent" />
      <div class="min-w-0 flex-1 bg-accent-soft px-card py-[12px]">
        <p class="text-caption font-semibold text-accent">Über mich</p>
        <p class="mt-[4px] font-serif text-body leading-[26px] text-on-accent-soft">{{ member.about }}</p>
      </div>
    </div>
    <div v-else class="px-card py-[12px]" :class="hairline">
      <Overline>Über mich</Overline>
      <p class="mt-[6px] text-body text-ink" :class="prose">{{ member.about }}</p>
    </div>
  </div>

  <!-- C — Kopf und Zahlen: die Kacheln sind die einzigen Kästen. -->
  <div v-else class="flex flex-col">
    <div v-if="stats.length" class="grid gap-sm" :class="stats.length > 2 ? 'grid-cols-3' : 'grid-cols-2'">
      <Tile
        v-for="stat in stats"
        :key="stat.label"
        flush
        class="flex min-h-[78px] flex-col justify-between px-[12px] py-[11px]"
      >
        <p
          class="text-ink"
          :class="stat.big ? ['text-title leading-none tabular-nums', heading] : 'text-label leading-[19px] font-medium'"
        >
          {{ stat.value }}
        </p>
        <p class="mt-[8px] text-caption leading-[16px] text-ink-muted">{{ stat.label }}</p>
      </Tile>
    </div>

    <section class="mt-[18px]">
      <Overline>Top 3</Overline>
      <SparkleList class="mt-[8px]">
        <SparkleItem v-for="(book, index) in member.top3" :key="book.title" :index="index + 1">
          <span class="text-ink">{{ book.title }}</span
          ><span class="text-ink-muted"> — {{ book.author }}</span>
        </SparkleItem>
      </SparkleList>
    </section>

    <section class="mt-[16px] flex items-baseline gap-md">
      <Overline class="min-w-0 flex-1">Nicht meins</Overline>
      <span class="shrink-0 text-body text-ink-muted" :class="prose">{{ nope }}</span>
    </section>

    <section class="mt-[16px]">
      <Overline>Über mich</Overline>
      <Callout class="mt-[8px] block" emphasis>{{ member.about }}</Callout>
    </section>
  </div>
</template>
