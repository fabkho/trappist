<script setup lang="ts">
import { feed as copy } from '~/copy/feed'
import type { FeedPost } from '~/data/feed'
import type { ReactionEmoji } from '~/data/reactions'
import { announcementParts, postTime } from './time'

// The pinned announcement of the Orga (docs/plans/feed.md, mock a1): Libellus' lit card (Home's reading card:
// `UiAmbient shape="card"` on `bg-surface-raised rounded-lg shadow-raised edge-faint`), the pools drawn from the
// accent (`announcePoolA/B`, `--opacity-announce`) instead of a cover's colours. The one lit card of the app
// (docs/DESIGN.md §11). A mono eyebrow with the pin, the first line as the headline in the serif, the rest muted
// in Geist, then who pinned it (the author) and the reactions.
const props = defineProps<{ post: FeedPost; reacting: boolean }>()
const emit = defineEmits<{
  open: []
  member: []
  menu: []
  react: [emoji: ReactionEmoji]
  bar: []
  closeBar: []
  reactors: []
}>()

const parts = computed(() => announcementParts(props.post.body))
const time = computed(() => postTime(props.post.createdAt))
const pool = { a: 'var(--color-announce-pool-a)', b: 'var(--color-announce-pool-b)' }
</script>

<template>
  <article
    class="relative flex flex-col overflow-hidden rounded-lg bg-surface-raised p-inset shadow-raised edge"
    :aria-label="copy.pinned.label"
    data-testid="feed.pinned"
    :data-post-id="post.id"
  >
    <UiAmbient :colors="null" shape="card" :pool="pool" strength="var(--opacity-announce)" />

    <div class="relative flex items-center gap-xs">
      <span class="eyebrow flex min-w-0 flex-1 items-center gap-xs text-accent-ink">
        <UiIcon name="pin" :size="14" />
        <span class="truncate">{{ copy.pinned.eyebrow }}</span>
      </span>
      <button
        type="button"
        class="-mt-xs -mr-xs flex size-(--size-touch) shrink-0 items-center justify-center rounded-pill text-ink-muted"
        :aria-label="copy.card.menu(post.authorName)"
        aria-haspopup="dialog"
        data-testid="feed.menu"
        @click="emit('menu')"
      >
        <UiIcon name="more" :size="22" />
      </button>
    </div>

    <button
      v-if="parts.headline || parts.rest"
      type="button"
      class="relative -mt-xs block w-full text-left"
      :aria-label="copy.card.open(post.authorName)"
      data-testid="feed.open"
      @click="emit('open')"
    >
      <h2 v-if="parts.headline" class="book-title text-headline break-words text-ink" data-testid="feed.headline">{{ parts.headline }}</h2>
      <p
        v-if="parts.rest"
        class="line-clamp-6 break-words whitespace-pre-line"
        :class="parts.headline ? 'mt-xs text-body text-ink-muted' : 'font-serif text-callout text-ink'"
        data-testid="feed.body"
      >
        {{ parts.rest }}
      </p>
    </button>

    <FeedImages v-if="post.images.length > 0" class="relative mt-sm" :images="post.images" :name="post.authorName" />

    <div class="relative mt-md flex items-center gap-sm">
      <button type="button" class="shrink-0 rounded-pill" :aria-label="copy.card.face(post.authorName)" data-testid="feed.face" @click="emit('member')">
        <MemberAvatar :member-id="post.authorId" :name="post.authorName" :photo="post.avatarUrl" size="xs" />
      </button>
      <span class="min-w-0 flex-1 truncate text-caption text-ink-muted">
        <span data-testid="feed.author">{{ post.authorName }}</span>
        <span class="figures text-ink-faint"> · {{ time }}</span>
      </span>
    </div>

    <FeedReactionRow
      class="relative mt-sm"
      :post="post"
      :reacting="reacting"
      comments
      @comments="emit('open')"
      @react="(emoji) => emit('react', emoji)"
      @bar="emit('bar')"
      @close-bar="emit('closeBar')"
      @reactors="emit('reactors')"
    />
  </article>
</template>
