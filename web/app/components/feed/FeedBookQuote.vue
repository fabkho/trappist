<script setup lang="ts">
import type { FeedPost } from '~/data/feed'
import { useFeedStore } from '~/stores/feed'

// A passage from a book (r10-feed-book, idea 3): the panel is `BookQuotePanel` (components/book, props only, shared with
// the chat's book card); here it is wired to the Feed's store. A tap opens the passage large (`FeedBookHost`).
const props = defineProps<{ post: FeedPost }>()
const store = useFeedStore()
</script>

<template>
  <BookQuotePanel :book="post.book!" testid="feed" @open-quote="store.openQuote(props.post)" />
</template>
