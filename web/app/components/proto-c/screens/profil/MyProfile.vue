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
import Tile from '../../kit/Tile.vue'
import { useVariantClasses } from '../../variants'

/**
 * Mein Profil (SPEC.md §4.5) — das eigene Gesicht zuerst, dann die Abschnitte
 * des Profil-Sheets in derselben Reihenfolge, zuletzt der Weg zu den
 * Einstellungen. Der Kopf steht links statt mittig: so passen alle fünf
 * Abschnitte und die Zeile zu den Einstellungen auf einen Schirm.
 *
 * V4 baut denselben Inhalt aus den **Kacheln der Inbox** (`screens/inbox/Inbox.vue`):
 * gleiche Radien, gleiche Abstände, gleiche Füllungen — die beiden Tabs sollen
 * sich wie Geschwister lesen. Deshalb ist das hier der eine Schirm mit zwei
 * Aufbauten; alles andere (Typografie, Marken, Callout) kommt wie überall aus
 * den Motiven.
 *
 * `layout="kacheln"` zeichnet die Kacheln in jeder Variante — die Registry
 * stellt diesen Aufbau neben die drei Entwürfe aus `MyProfileV4.vue`.
 */
const props = withDefaults(defineProps<{ layout?: 'auto' | 'kacheln' }>(), { layout: 'auto' })

const { variant, motifs, heading, prose } = useVariantClasses()

const bento = computed(() => props.layout === 'kacheln' || variant.value.key === 'v4')
</script>

<template>
  <div class="relative h-full overflow-hidden bg-surface">
    <!-- Briefpapier: Nadelstreifen als Briefkopf hinter der oberen Kante. -->
    <Pinstripes v-if="motifs.pinstripes" :height="52" />

    <!-- V4: Bento, wie die Inbox. -->
    <div v-if="bento" class="relative h-full overflow-hidden px-[20px] pt-[54px] pb-[100px]">
      <div class="flex flex-col gap-sm">
        <!-- Kopfkachel -->
        <Tile flush class="flex items-center gap-md px-[14px] py-[14px]">
          <Avatar :member="me" :size="56" />
          <div class="min-w-0 flex-1">
            <h1 class="truncate text-heading font-semibold text-ink" :class="heading">{{ me.name }}</h1>
            <p class="mt-[1px] text-caption tabular-nums text-ink-muted">{{ me.age }} · {{ me.city }}</p>
          </div>
          <button
            type="button"
            class="h-[32px] shrink-0 rounded-pill bg-surface-low px-[12px] text-caption font-medium text-ink"
          >
            Bearbeiten
          </button>
        </Tile>

        <!-- Wochenenden, mit der Zahl rechts wie die Gespräche in der Inbox -->
        <Tile flush class="px-[14px] py-[14px]">
          <div class="flex items-center gap-sm">
            <Overline class="min-w-0 flex-1">Wochenenden</Overline>
            <span class="shrink-0 text-caption tabular-nums text-ink-faint">{{ me.weekends.length }}</span>
          </div>
          <SparkleList class="mt-[6px]">
            <SparkleItem v-for="weekend in me.weekends" :key="weekend">{{ weekend }}</SparkleItem>
          </SparkleList>
        </Tile>

        <!-- Zwei kleine Kacheln nebeneinander -->
        <div class="grid grid-cols-2 gap-sm">
          <Tile flush class="px-[14px] py-[14px]">
            <Overline>Lieblingsgenre</Overline>
            <p class="mt-[6px] text-label text-ink">{{ me.genre }}</p>
          </Tile>

          <Tile flush class="px-[14px] py-[14px]">
            <Overline>Nicht meins</Overline>
            <p class="mt-[6px] text-label text-ink-muted">{{ me.nope }}</p>
          </Tile>
        </div>

        <!-- Top 3 -->
        <Tile flush class="px-[14px] py-[14px]">
          <Overline>Top 3</Overline>
          <SparkleList class="mt-[6px]">
            <SparkleItem v-for="(book, index) in me.top3" :key="book.title" :index="index + 1">
              <span class="text-ink">{{ book.title }}</span
              ><span class="text-ink-muted"> — {{ book.author }}</span>
            </SparkleItem>
          </SparkleList>
        </Tile>

        <!-- Über mich -->
        <Tile flush class="px-[14px] py-[14px]">
          <Overline>Über mich</Overline>
          <Callout class="mt-[6px] block" emphasis>{{ me.about }}</Callout>
        </Tile>

        <!-- Einstellungen -->
        <Tile flush class="flex min-h-[52px] items-center gap-md px-[14px] py-[10px]">
          <span class="text-ink-muted"><Icon name="gear" :size="20" /></span>
          <span class="flex-1 text-body text-ink">Einstellungen</span>
          <span class="text-ink-faint"><Icon name="chevronRight" :size="18" /></span>
        </Tile>
      </div>
    </div>

    <!-- V1–V3: der Schirm in Abschnitten. -->
    <div v-else class="relative h-full overflow-hidden px-[20px] pb-[96px]">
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
