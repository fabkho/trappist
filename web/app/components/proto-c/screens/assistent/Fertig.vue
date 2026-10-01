<script setup lang="ts">
import Pinstripes from '~/components/proto/Pinstripes.vue'
import { me } from '../../data'
import { useVariantClasses } from '../../variants'
import Avatar from '../../kit/Avatar.vue'
import Bow from '../../kit/Bow.vue'
import Button from '../../kit/Button.vue'
import Chip from '../../kit/Chip.vue'
import Overline from '../../kit/Overline.vue'
import SparkleItem from '../../kit/SparkleItem.vue'
import SparkleList from '../../kit/SparkleList.vue'

/**
 * The end of the wizard and one of the two signature moments of the round, so
 * the bow is drawn here in V2 *and* V3. It shows what the answers became — her
 * own card, as the others will see it — and opens the map (SPEC.md §4.1 U5).
 */
const { card, heading, motifs, prose } = useVariantClasses()
</script>

<template>
  <div class="relative flex h-full flex-col overflow-hidden bg-surface">
    <Pinstripes v-if="motifs.pinstripes" :height="34" />

    <div class="relative flex flex-1 flex-col justify-center gap-xl px-[20px] pt-[80px] pb-md">
      <header class="flex flex-col items-center gap-sm text-center">
        <Bow signature :size="34" />
        <h1 class="text-title font-medium text-ink" :class="heading">Dein Profil steht</h1>
        <p class="max-w-[300px] text-body text-balance text-ink-muted" :class="prose">
          Die Karte ist jetzt für dich offen. Du siehst, wer sonst auf deinen Wochenenden war, und
          kannst die Ersten anschreiben.
        </p>
      </header>

      <!-- Ihr eigenes Profil, so wie es die anderen im Sheet sehen. -->
      <div class="p-card" :class="card">
        <div class="flex items-center gap-md">
          <Avatar :member="me" size="lg" />
          <div class="min-w-0">
            <p class="truncate text-heading font-semibold text-ink" :class="heading">{{ me.short }}</p>
            <p class="mt-[1px] text-label tabular-nums text-ink-muted">{{ me.age }} · {{ me.city }}</p>
          </div>
        </div>

        <div class="my-md h-px bg-outline/50" />

        <Overline>Wochenenden</Overline>
        <div v-if="!motifs.sparkle" class="mt-sm flex flex-wrap gap-sm">
          <Chip v-for="weekend in me.weekends" :key="weekend">{{ weekend }}</Chip>
        </div>
        <SparkleList v-else class="mt-sm">
          <SparkleItem v-for="weekend in me.weekends" :key="weekend">{{ weekend }}</SparkleItem>
        </SparkleList>

        <Overline class="mt-md">Lieblingsgenre</Overline>
        <p class="mt-sm text-body text-ink" :class="prose">{{ me.genre }}</p>
      </div>
    </div>

    <footer class="relative px-[20px] pb-[34px]">
      <Button tone="primary">Zur Karte</Button>
    </footer>
  </div>
</template>
