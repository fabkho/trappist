<script setup lang="ts">
import type { FeedPost } from '~/data/feed'
import { useFeedStore } from '~/stores/feed'

// A book post of status „Lese gerade“, „Gerade beendet“ or „Lese ich als Nächstes“ (r10-feed-book): the card is
// `BookReadingCard` (components/book, props only, shared with the chat's book card); here it is wired to the Feed's store.
// Her words are the card's body, which `FeedPostCard` draws after this.
const props = defineProps<{ post: FeedPost }>()
const store = useFeedStore()
</script>

<template>
  <BookReadingCard :book="post.book!" testid="feed" @open-book="store.openBook(props.post)" />
</template>
