<script setup lang="ts">
import { BOOKS, MEMBERS, mockPost } from '~/components/feed/book/mock'
import type { MockMember as Member } from '~/components/feed/book/mock'
import { useThemeStore } from '~/stores/theme'

// Dev only (r10-feed-book, phase 1): three ideas for the Feed's book post, as real components on the app's tokens
// with invented data. `?v=` picks the idea (reading · buddy · quote; none: all three in one feed), `?view=` what to see:
// `feed` the card among the others, `create` the composer sheet, `tap` what a tap does (book sheet, joiners, quote);
// `?theme=papier|blau`. Not linked from anywhere, reachable signed out only in `nuxt dev` (middleware/auth.global.ts),
// gone again before the real feature lands.
definePageMeta({ layout: false })
useHead({ title: 'Buch-Beiträge (Entwurf)' })

const route = useRoute()
const v = computed(() => String(route.query.v ?? 'all'))
const view = computed(() => String(route.query.view ?? 'feed'))
const status = computed(() => String(route.query.status ?? ''))

const themeStore = useThemeStore()
onMounted(() => {
  const t = route.query.theme
  if (t === 'papier' || t === 'blau') themeStore.set(t)
})

const [ida, lena, marta, sofia, hanna, jule] = MEMBERS as [Member, Member, Member, Member, Member, Member]
const composerOpen = ref(view.value === 'create')
const composerStatus = computed(() => (v.value === 'buddy' ? 'buddy' : v.value === 'quote' ? 'quote' : status.value === 'finished' ? 'finished' : 'reading'))
const composerBook = computed(() => (v.value === 'buddy' ? BOOKS.homo : v.value === 'quote' ? BOOKS.effi : BOOKS.zauber))
const tap = computed(() => view.value === 'tap')
const show = (name: string) => v.value === 'all' || v.value === name
</script>

<template>
  <div class="safe-x mx-auto flex min-h-dvh w-full max-w-(--size-max-content) flex-col bg-surface">
    <main class="flex-1 px-screen pt-lg pb-xl" data-testid="dev.bookPost">
      <header class="bar-top flex flex-col gap-sm pb-md">
        <p class="eyebrow">Entwurf · Buch-Beiträge</p>
        <h1 class="text-large-title">Feed</h1>
      </header>

      <div class="flex flex-col gap-md">
        <!-- 1 · Lese gerade / Gerade beendet -->
        <template v-if="show('reading')">
          <FeedBookReading
            :post="mockPost('b1', ida, 14, { reactions: { '📚': 3, '❤️': 1 }, commentCount: 2 })"
            :book="BOOKS.zauber"
            status="reading"
            :page="320"
            body="Seit zwei Wochen jeden Abend ein Kapitel. Langsam, aber ich möchte nichts davon verpassen."
            shelf="sub"
            :sheet="tap && v === 'reading' && status !== 'finished'"
          />
          <FeedBookReading
            :post="mockPost('b2', lena, 180, { reactions: { '❤️': 5, '🔥': 2 }, commentCount: 4, myReaction: '❤️' })"
            :book="BOOKS.verity"
            status="finished"
            :stars="4"
            verdict="Ein Thriller, bei dem ich nachts das Licht anließ."
            body="In zwei Tagen durch. Wer hat es auch gelesen?"
            :sheet="tap && v === 'reading' && status === 'finished'"
          />
        </template>

        <!-- 2 · Wer liest mit? -->
        <FeedBookBuddy
          v-if="show('buddy')"
          :post="mockPost('b3', marta, 60 * 5, { reactions: { '📚': 6, '❤️': 2 }, commentCount: 7, visibility: 'all' })"
          :book="BOOKS.homo"
          from="1. November"
          body="Hat jemand Lust, Homo faber zusammen zu lesen? Es ist dünn, wir schaffen es in drei Wochen."
          :joiners="[lena, sofia, hanna, jule, ida]"
          shelf="top"
          :sheet="tap && v === 'buddy' ? (status === 'book' ? 'book' : 'joiners') : null"
          :joined="tap && v === 'buddy' && status !== 'book'"
        />

        <!-- 3 · Stelle -->
        <FeedBookQuote
          v-if="show('quote')"
          :post="mockPost('b4', sofia, 60 * 26, { reactions: { '❤️': 9, '📚': 4 }, commentCount: 3 })"
          :book="BOOKS.effi"
          quote="Ach, Luise, lass … das ist ein zu weites Feld."
          :page="299"
          body="Der letzte Satz. Ich habe das Buch zugeklappt und eine Weile nur dagesessen."
          :sheet="tap && v === 'quote' ? (status === 'book' ? 'book' : 'quote') : null"
        />
      </div>
    </main>

    <FeedBookComposer v-model:open="composerOpen" :book="composerBook" :status="composerStatus" />
  </div>
</template>
