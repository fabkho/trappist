<script setup lang="ts">
import { feed as copy } from '~/copy/feed'
import { reactionTotal, topReactions, type FeedPost } from '~/data/feed'
import { REACTIONS, type ReactionEmoji } from '~/data/reactions'

// The reactions of a post (chip with who chose what, heart that opens the capsule), under a card or the pinned one.
// `comments`: the count of comments, which opens the post (not on the post's own page: its comments are right below).
const props = withDefaults(defineProps<{ post: FeedPost; reacting: boolean; comments?: boolean }>(), { comments: false })
const emit = defineEmits<{ react: [emoji: ReactionEmoji]; bar: []; closeBar: []; reactors: []; comments: [] }>()

const total = computed(() => reactionTotal(props.post))
const top = computed(() => topReactions(props.post, REACTIONS))
const summary = computed(() => copy.card.reactionsLabel(top.value.map((e) => `${e} ${props.post.reactions[e]}`).join(', ')))
</script>

<template>
  <footer class="flex items-center gap-sm">
    <button
      v-if="total > 0"
      type="button"
      class="figures inline-flex h-(--size-button-sm) items-center gap-xs rounded-pill px-ms text-caption"
      :class="post.myReaction ? 'bg-accent-soft text-accent-ink' : 'bg-fill text-ink-muted edge-faint'"
      :aria-label="summary"
      data-testid="feed.reactions"
      @click="emit('reactors')"
    >
      <span class="flex" aria-hidden="true">
        <span v-for="emoji in top" :key="emoji" :data-emoji="emoji">{{ emoji }}</span>
      </span>
      <span data-testid="feed.reactionCount">{{ total }}</span>
    </button>

    <button
      v-if="comments"
      type="button"
      class="figures ml-auto inline-flex h-(--size-button-sm) items-center gap-xs rounded-pill px-ms text-caption text-ink-faint"
      :aria-label="copy.card.comments(post.commentCount)"
      data-testid="feed.commentsButton"
      @click="emit('comments')"
    >
      <UiIcon name="chat" :size="18" />
      <span v-if="post.commentCount > 0" data-testid="feed.commentCount">{{ post.commentCount }}</span>
    </button>

    <div class="relative" :class="comments ? '' : 'ml-auto'" data-reaction-zone>
      <Transition name="feed-react">
        <UiReactionBar
          v-if="reacting"
          class="absolute right-0 bottom-full z-10 mb-xs origin-bottom-right"
          testid="feed"
          :emojis="REACTIONS"
          :current="post.myReaction"
          focus-on-open
          @pick="(emoji) => emit('react', emoji as ReactionEmoji)"
          @close="emit('closeBar')"
        />
      </Transition>
      <button
        type="button"
        class="-my-xs -mr-xs flex size-(--size-touch) items-center justify-center rounded-pill"
        :class="post.myReaction ? 'text-ink' : 'text-ink-faint'"
        :aria-label="copy.card.react"
        :aria-expanded="reacting"
        data-testid="feed.react"
        @click="reacting ? emit('closeBar') : emit('bar')"
      >
        <span v-if="post.myReaction" class="text-title" aria-hidden="true" data-testid="feed.mine">{{ post.myReaction }}</span>
        <UiIcon v-else name="heart" :size="22" />
      </button>
    </div>
  </footer>
</template>

<style scoped>
/* The capsule rises a little and fades in over `standard`, leaves over `exit` (the chat's does the same). */
.feed-react-enter-active {
  transition:
    opacity var(--duration-standard) var(--ease-standard),
    scale var(--duration-standard) var(--ease-standard),
    translate var(--duration-standard) var(--ease-standard);
}
.feed-react-leave-active {
  transition:
    opacity var(--duration-exit) var(--ease-exit),
    scale var(--duration-exit) var(--ease-exit);
}
.feed-react-enter-from,
.feed-react-leave-to {
  opacity: 0;
  scale: 0.92;
}
.feed-react-enter-from {
  translate: 0 var(--spacing-xs);
}
</style>
