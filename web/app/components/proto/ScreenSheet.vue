<script setup lang="ts">
import Avatar from './Avatar.vue'
import Chip from './Chip.vue'
import Icon from './Icon.vue'
import ScreenMap from './ScreenMap.vue'
import { byId } from './data'

// Profil-Sheet über der abgedunkelten Karte, Detent zwischen medium und large.
defineProps<{ tabBar: string }>()

const member = byId('clara')
</script>

<template>
  <div class="relative h-full overflow-hidden bg-surface">
    <ScreenMap :tab-bar="tabBar" />
    <div class="absolute inset-0 z-20 bg-ink/30" />

    <section
      class="absolute inset-x-0 bottom-0 z-20 flex h-[664px] flex-col rounded-t-xl bg-surface-lowest shadow-chrome"
    >
      <!-- Grabber -->
      <div class="flex justify-center pt-[8px] pb-[2px]">
        <span class="h-[5px] w-[36px] rounded-full bg-surface-high" />
      </div>

      <div class="flex-1 overflow-y-auto px-[20px] pb-md">
        <header class="flex flex-col items-center pt-sm text-center">
          <Avatar :member="member" :size="96" />
          <h2 class="mt-md font-serif text-title font-medium text-ink">{{ member.short }}</h2>
          <p class="mt-[2px] text-label tabular-nums text-ink-muted">{{ member.age }} · {{ member.city }}</p>
        </header>

        <div class="mt-lg">
          <p class="text-overline font-semibold tracking-overline text-ink-faint uppercase">Wochenenden</p>
          <div class="mt-sm flex flex-wrap gap-sm">
            <Chip v-for="weekend in member.weekends" :key="weekend">{{ weekend }}</Chip>
          </div>
        </div>

        <div class="mt-lg">
          <p class="text-overline font-semibold tracking-overline text-ink-faint uppercase">Lieblingsgenre</p>
          <div class="mt-sm flex flex-wrap gap-sm">
            <Chip selected>{{ member.genre }}</Chip>
          </div>
        </div>

        <div class="mt-lg">
          <p class="text-overline font-semibold tracking-overline text-ink-faint uppercase">Top 3</p>
          <ol class="mt-sm">
            <li
              v-for="(book, i) in member.top3"
              :key="book.title"
              class="flex min-h-[44px] items-start gap-md border-b-[0.5px] border-outline/50 py-[10px] last:border-0"
            >
              <span class="text-caption leading-[24px] tabular-nums text-ink-faint">{{ i + 1 }}</span>
              <span class="text-body text-ink"
                >{{ book.title }} <span class="text-ink-muted">— {{ book.author }}</span></span
              >
            </li>
          </ol>
        </div>

        <div class="mt-lg">
          <p class="text-overline font-semibold tracking-overline text-ink-faint uppercase">Nicht meins</p>
          <p class="mt-[6px] text-body text-ink-muted">{{ member.nope }}</p>
        </div>

        <div class="mt-lg">
          <p class="text-overline font-semibold tracking-overline text-ink-faint uppercase">Über mich</p>
          <p class="mt-[6px] text-body text-ink">{{ member.about }}</p>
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
