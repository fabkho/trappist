<script setup lang="ts">
import { useFeedStore } from '~/stores/feed'

// The fields of a new book post in the composer's sheet (r10-feed-book): `BookFields` (components/book, props only) on the
// store's draft (`composer.book`); the checks are `bookDraftProblem`. Her words and „Wer sieht das?“ are the composer's own, under this.
const store = useFeedStore()
</script>

<template>
  <BookFields :draft="store.composer.book" :problem="store.bookProblem" :busy="store.composer.busy" testid="feed" @edit="store.composer.error = null" />
</template>
