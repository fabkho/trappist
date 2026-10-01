<script setup lang="ts">
import Avatar from './Avatar.vue'
import Bow from './Bow.vue'
import Callout from './Callout.vue'
import Chip from './Chip.vue'
import Icon from './Icon.vue'
import Overline from './Overline.vue'
import Pinstripes from './Pinstripes.vue'
import ScreenMap from './ScreenMap.vue'
import Sparkle from './Sparkle.vue'
import { byId } from './data'
import { useStilClasses } from './stil'

// Profil-Sheet über der abgedunkelten Karte, Detent zwischen medium und large.
defineProps<{ tabBar: string }>()

const member = byId('clara')

const { brief, heading } = useStilClasses()

// "Thriller mit Serienmördern, Ratgeber über Produktivität" ist im Briefpapier
// eine ✦-Liste statt eines Satzes.
const nope = computed(() => member.nope.split(', '))
</script>

<template>
  <div class="relative h-full overflow-hidden bg-surface">
    <ScreenMap :tab-bar="tabBar" />
    <div class="absolute inset-0 z-20 bg-ink/30" />

    <section
      class="absolute inset-x-0 bottom-0 z-20 flex h-[664px] flex-col overflow-hidden rounded-t-xl bg-surface-lowest shadow-chrome"
    >
      <!-- Briefpapier: Nadelstreifen nur als schmales Band an der Sheet-Kante. -->
      <Pinstripes v-if="brief" :height="20" />

      <!-- Grabber -->
      <div class="relative flex justify-center pb-[2px]" :class="brief ? 'pt-[22px]' : 'pt-[8px]'">
        <span class="h-[5px] w-[36px] rounded-full bg-surface-high" />
      </div>

      <div class="flex-1 overflow-y-auto px-[20px] pb-md">
        <header class="flex flex-col items-center pt-sm text-center">
          <Avatar :member="member" :size="96" />
          <Bow v-if="brief" :size="26" class="mt-md" />
          <h2 class="text-title font-medium text-ink" :class="[heading, brief ? 'mt-[4px]' : 'mt-md']">
            {{ member.short }}
          </h2>
          <p class="mt-[2px] text-label tabular-nums text-ink-muted">{{ member.age }} · {{ member.city }}</p>
        </header>

        <div class="mt-lg">
          <Overline>Wochenenden</Overline>
          <div v-if="!brief" class="mt-sm flex flex-wrap gap-sm">
            <Chip v-for="weekend in member.weekends" :key="weekend">{{ weekend }}</Chip>
          </div>
          <ul v-else class="mt-[10px] flex flex-col gap-[6px]">
            <li v-for="weekend in member.weekends" :key="weekend" class="flex items-start gap-[10px]">
              <Sparkle class="mt-[7px] shrink-0 text-ink-faint" />
              <span class="font-serif text-body text-ink">{{ weekend }}</span>
            </li>
          </ul>
        </div>

        <div class="mt-lg">
          <Overline>Lieblingsgenre</Overline>
          <div class="mt-sm flex flex-wrap gap-sm">
            <Chip selected>{{ member.genre }}</Chip>
          </div>
        </div>

        <div class="mt-lg">
          <Overline>Top 3</Overline>
          <ol class="mt-sm">
            <li
              v-for="(book, i) in member.top3"
              :key="book.title"
              class="flex items-start gap-md"
              :class="
                brief
                  ? 'py-[5px]'
                  : 'min-h-[44px] border-b-[0.5px] border-outline/50 py-[10px] last:border-0'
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
        </div>

        <div class="mt-lg">
          <Overline>Nicht meins</Overline>
          <p v-if="!brief" class="mt-[6px] text-body text-ink-muted">{{ member.nope }}</p>
          <ul v-else class="mt-[10px] flex flex-col gap-[6px]">
            <li v-for="item in nope" :key="item" class="flex items-start gap-[10px]">
              <Sparkle class="mt-[7px] shrink-0 text-ink-faint" />
              <span class="font-serif text-body text-ink-muted">{{ item }}</span>
            </li>
          </ul>
        </div>

        <div class="mt-lg">
          <Overline>Über mich</Overline>
          <Callout class="mt-[10px] block">{{ member.about }}</Callout>
        </div>
      </div>

      <footer class="border-t-[0.5px] border-outline/50 px-[20px] pt-md pb-[34px]">
        <button
          type="button"
          class="flex h-[50px] w-full items-center justify-center gap-sm rounded-pill bg-accent text-label font-medium text-on-accent"
        >
          <Icon name="heart" :size="19" />
          Verbinden
        </button>
      </footer>
    </section>
  </div>
</template>
