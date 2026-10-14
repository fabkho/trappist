<script setup lang="ts">
import { feedBook as copy } from '~/copy/feedBook'
import { shelfHint, type FeedBook } from '~/data/feedBook'
import { useProfileStore } from '~/stores/profile'

// „Steht auch auf deinem SuB“ / „Eines deiner Lieblingsbücher“ (r10-feed-book): a quiet mono line under a book post
// when the book is on the viewer's own SuB or among her Lieblingsbücher; never for „Nicht meins“ and never for her own
// post. Decided on her phone from her own profile (`shelfHint`): nothing about her shelf is sent anywhere.
const props = defineProps<{ book: FeedBook; mine: boolean }>()
const profile = useProfileStore()

const hint = computed(() => {
  if (props.mine) return null
  const p = profile.profile
  if (!p) return null
  return shelfHint(props.book, { sub: p.more?.subBooks ?? [], top: p.topBooks ?? [] })
})
</script>

<template>
  <p v-if="hint" class="figures mt-sm flex items-center gap-xs text-meta text-accent-ink" data-testid="feed.shelfHint" :data-shelf="hint">
    <UiIcon name="book" :size="13" />
    {{ hint === 'sub' ? copy.shelf.sub : copy.shelf.top }}
  </p>
</template>
