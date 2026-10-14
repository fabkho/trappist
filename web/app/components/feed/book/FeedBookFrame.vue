<script setup lang="ts">
import { feed as copy } from '~/copy/feed'
import { feedBook } from '~/copy/feedBook'
import type { FeedPost } from '~/data/feed'
import type { ReactionEmoji } from '~/data/reactions'
import { postTime } from '../time'

// The chrome every book post shares with the text post (FeedPostCard): her face and name over the mono line, the „⋯“
// menu, then the variant's own body (default slot), the shelf hint when the viewer has the book on her own shelf, and
// the reactions + comments row. Reactions work in the prototype (local state only).
const props = defineProps<{ post: FeedPost; shelf?: 'sub' | 'top' | null }>()
const post = ref<FeedPost>({ ...props.post })
const reacting = ref(false)

function react(emoji: ReactionEmoji) {
  const mine = post.value.myReaction
  const counts = { ...post.value.reactions }
  if (mine) counts[mine] = Math.max(0, (counts[mine] ?? 1) - 1)
  if (mine === emoji) post.value = { ...post.value, myReaction: null, reactions: counts }
  else {
    counts[emoji] = (counts[emoji] ?? 0) + 1
    post.value = { ...post.value, myReaction: emoji, reactions: counts }
  }
  reacting.value = false
}
</script>

<template>
  <article class="relative flex flex-col rounded-lg bg-surface-raised p-inset shadow-raised edge-faint" data-testid="feed.post">
    <header class="flex items-center gap-ms">
      <MemberAvatar :member-id="post.authorId" :name="post.authorName" size="md" />
      <div class="flex min-w-0 flex-1 flex-col">
        <span class="book-title truncate text-callout italic" data-testid="feed.author">{{ post.authorName }}</span>
        <span class="figures flex min-w-0 items-center gap-xs whitespace-nowrap text-meta text-ink-faint">
          <span>{{ postTime(post.createdAt) }}</span>
          <span aria-hidden="true">·</span>
          <UiIcon :name="post.visibility === 'all' ? 'globe' : 'people'" :size="12" />
          <span>{{ copy.card.visibility[post.visibility] }}</span>
        </span>
      </div>
      <button
        type="button"
        class="-mr-xs flex size-(--size-touch) shrink-0 items-center justify-center rounded-pill text-ink-faint"
        :aria-label="copy.card.menu(post.authorName)"
      >
        <UiIcon name="more" :size="22" />
      </button>
    </header>

    <slot />

    <p
      v-if="shelf"
      class="figures mt-sm flex items-center gap-xs text-meta text-accent-ink"
      data-testid="feed.shelfHint"
    >
      <UiIcon name="book" :size="13" />
      {{ shelf === 'sub' ? feedBook.shelf.sub : feedBook.shelf.top }}
    </p>

    <FeedReactionRow
      class="mt-md"
      :post="post"
      :reacting="reacting"
      comments
      @comments="() => {}"
      @react="react"
      @bar="reacting = !reacting"
      @close-bar="reacting = false"
      @reactors="() => {}"
    />
  </article>
</template>
