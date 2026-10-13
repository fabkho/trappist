<script setup lang="ts">
import { bookSheet } from '~/copy/bookSheet'
import { bookButton } from '~/data/bookLinks'
import type { Book } from '~/data/profile'

// What a tap on a book of another member opens (Lieblingsbücher, „Hat mir nicht gefallen“): the cover large, the
// title and author, the Klappentext when it is known, and one button to the book in the viewer's own book app
// (her profile links, `bookButton`; none: Open Library). The link opens in a new browsing context so the system may
// hand it to the app. Libellus has no book-detail sheet of its own (its Book page is a route), so this is the layer's
// UiSheet with Libellus' facts typography (docs/parity.md, "Buchblatt").
const props = defineProps<{ book: Book }>()
const open = defineModel<boolean>('open', { required: true })

const profile = useProfileStore()
const button = computed(() => bookButton(profile.profile?.handles, props.book))
</script>

<template>
  <UiSheet v-model:open="open" :title="bookSheet.title" :action="bookSheet.done" :cancel="false" testid="book.sheet" @action="open = false">
    <div class="flex flex-col items-center gap-lg px-screen pb-lg pt-md">
      <UiCover :title="book.title" :authors="book.author ? [book.author] : []" :src="book.cover ?? null" size="xl" decorative />
      <div class="flex flex-col items-center gap-xs text-center">
        <h2 class="text-title text-ink" data-testid="book.title">{{ book.title }}</h2>
        <p v-if="book.author" class="text-subhead text-ink-muted" data-testid="book.author">{{ bookSheet.by(book.author) }}</p>
      </div>
      <section v-if="book.blurb" class="w-full" aria-labelledby="book-blurb">
        <h3 id="book-blurb" class="eyebrow">{{ bookSheet.blurbHeading }}</h3>
        <p class="mt-sm whitespace-pre-line text-body text-ink" data-testid="book.blurb">{{ book.blurb }}</p>
      </section>
      <UiButton
        :to="button.href"
        block
        target="_blank"
        rel="noopener noreferrer"
        data-testid="book.open"
      >
        {{ bookSheet.open(button.app) }}
      </UiButton>
      <p class="text-caption text-ink-faint">{{ bookSheet.openHint }}</p>
    </div>
  </UiSheet>
</template>
