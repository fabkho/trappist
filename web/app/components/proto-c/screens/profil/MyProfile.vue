<script setup lang="ts">
import Icon from '~/components/proto/Icon.vue'
import Pinstripes from '~/components/proto/Pinstripes.vue'
import { me } from '../../data'
import Avatar from '../../kit/Avatar.vue'
import Bow from '../../kit/Bow.vue'
import Callout from '../../kit/Callout.vue'
import Card from '../../kit/Card.vue'
import Chip from '../../kit/Chip.vue'
import Overline from '../../kit/Overline.vue'
import SparkleItem from '../../kit/SparkleItem.vue'
import SparkleList from '../../kit/SparkleList.vue'
import TabBar from '../../kit/TabBar.vue'
import { useVariantClasses } from '../../variants'

/**
 * Mein Profil (SPEC.md §4.5) — das eigene Gesicht zuerst, dann die Abschnitte
 * des Profil-Sheets in derselben Reihenfolge, zuletzt der Weg zu den
 * Einstellungen. Der Kopf steht links statt mittig: so passen alle fünf
 * Abschnitte und die Zeile zu den Einstellungen auf einen Schirm.
 */
const { motifs, heading, prose } = useVariantClasses()
</script>

<template>
  <div class="relative h-full overflow-hidden bg-surface">
    <!-- Briefpapier: Nadelstreifen als Briefkopf hinter der oberen Kante. -->
    <Pinstripes v-if="motifs.pinstripes" :height="52" />

    <div class="relative h-full overflow-hidden px-[20px] pb-[96px]">
      <header class="flex items-center gap-md pt-[58px]">
        <Avatar :member="me" size="xl" />
        <div class="min-w-0 flex-1">
          <Bow class="mb-[2px]" :size="24" />
          <h1 class="truncate text-title font-medium text-ink" :class="heading">{{ me.name }}</h1>
          <p class="mt-[1px] text-label tabular-nums text-ink-muted">{{ me.age }} · {{ me.city }}</p>
          <button
            type="button"
            class="mt-sm flex h-[38px] items-center gap-[6px] rounded-pill px-[14px] text-label font-medium text-ink"
            :class="motifs.outlinedChips ? 'border border-outline bg-surface-lowest' : 'bg-surface-low'"
          >
            <Icon name="pencil" :size="16" />
            Bearbeiten
          </button>
        </div>
      </header>

      <section class="mt-[12px]">
        <Overline>Wochenenden</Overline>
        <SparkleList class="mt-[6px]">
          <SparkleItem v-for="weekend in me.weekends" :key="weekend">{{ weekend }}</SparkleItem>
        </SparkleList>
      </section>

      <section class="mt-[12px]">
        <Overline>Lieblingsgenre</Overline>
        <div class="mt-[6px] flex flex-wrap gap-sm">
          <Chip selected>{{ me.genre }}</Chip>
        </div>
      </section>

      <section class="mt-[12px]">
        <Overline>Top 3</Overline>
        <SparkleList class="mt-[6px]">
          <SparkleItem v-for="(book, index) in me.top3" :key="book.title" :index="index + 1">
            <span class="text-ink">{{ book.title }}</span
            ><span class="text-ink-muted"> — {{ book.author }}</span>
          </SparkleItem>
        </SparkleList>
      </section>

      <section class="mt-[12px]">
        <Overline>Nicht meins</Overline>
        <p class="mt-[6px] text-body text-ink-muted" :class="prose">{{ me.nope }}</p>
      </section>

      <section class="mt-[12px]">
        <Overline>Über mich</Overline>
        <Callout class="mt-[6px] block" emphasis>{{ me.about }}</Callout>
      </section>

      <Card flush class="mt-[12px] overflow-hidden">
        <div class="flex min-h-[52px] items-center gap-md px-card py-sm">
          <span class="text-ink-muted"><Icon name="gear" :size="22" /></span>
          <span class="flex-1 text-body text-ink">Einstellungen</span>
          <span class="text-ink-faint"><Icon name="chevronRight" :size="18" /></span>
        </div>
      </Card>
    </div>

    <TabBar active="profil" unread />
  </div>
</template>
