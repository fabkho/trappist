<script setup lang="ts">
import { feed as copy } from '~/copy/feed'
import type { FeedPost } from '~/data/feed'
import type { ReactionEmoji } from '~/data/reactions'
import { postTime } from './time'

// One post as a card (docs/plans/feed.md, variant A, the owner's choice; mock a1): `surface-raised`, `rounded-lg`,
// a hairline and `shadow-raised` like Friends' request card, her face and name (serif italic) over a mono line
// (how long ago · Alle / Nur Freunde · bearbeitet), the text in the serif, then the reactions as quiet chips (hers in
// the accent wash) and a heart that opens the reaction capsule. The „⋯“ is the menu. Libellus has no post card: this
// one is built from its parts (the raised card of Home's reading card, UiIcon, the serif).
//
// A post the Orga hid is greyed for its author with the sentence why, and offers the menu only (delete). In the
// list the text is cut after a few lines (the post opens on a tap); on the post's own page it is whole.
const props = withDefaults(defineProps<{ post: FeedPost; reacting?: boolean; whole?: boolean }>(), {
  reacting: false,
  whole: false,
})
const emit = defineEmits<{
  open: []
  member: []
  menu: []
  react: [emoji: ReactionEmoji]
  bar: []
  closeBar: []
  reactors: []
}>()

const time = computed(() => postTime(props.post.createdAt))
const names = copy.card
</script>

<template>
  <article
    class="relative flex flex-col rounded-lg bg-surface-raised p-inset shadow-raised edge-faint"
    :class="post.hidden && 'opacity-70'"
    data-testid="feed.post"
    :data-post-id="post.id"
    :data-visibility="post.visibility"
    :data-hidden="post.hidden || undefined"
  >
    <header class="flex items-center gap-ms">
      <button
        type="button"
        class="shrink-0 rounded-pill"
        :aria-label="copy.card.face(post.authorName)"
        data-testid="feed.face"
        @click="emit('member')"
      >
        <MemberAvatar :member-id="post.authorId" :name="post.authorName" :photo="post.avatarUrl" size="md" />
      </button>
      <div class="flex min-w-0 flex-1 flex-col">
        <span class="book-title truncate text-callout italic" data-testid="feed.author">{{ post.authorName }}</span>
        <span class="figures flex min-w-0 items-center gap-xs whitespace-nowrap text-meta text-ink-faint" data-testid="feed.meta">
          <span>{{ time }}</span>
          <span aria-hidden="true">·</span>
          <UiIcon :name="post.visibility === 'all' ? 'globe' : 'people'" :size="12" />
          <span data-testid="feed.visibility">{{ names.visibility[post.visibility] }}</span>
          <template v-if="post.editedAt">
            <span aria-hidden="true">·</span>
            <span data-testid="feed.edited">{{ copy.card.edited }}</span>
          </template>
        </span>
      </div>
      <button
        type="button"
        class="-mr-xs flex size-(--size-touch) shrink-0 items-center justify-center rounded-pill text-ink-faint"
        :aria-label="copy.card.menu(post.authorName)"
        aria-haspopup="dialog"
        data-testid="feed.menu"
        @click="emit('menu')"
      >
        <UiIcon name="more" :size="22" />
      </button>
    </header>

    <p v-if="post.hidden" class="mt-sm rounded-md bg-fill px-md py-sm text-caption text-ink-muted" data-testid="feed.hiddenNote">
      {{ copy.card.hidden }}
    </p>

    <p v-if="whole" class="mt-sm font-serif text-callout break-words whitespace-pre-line text-ink" data-testid="feed.body">
      {{ post.body }}
    </p>
    <button
      v-else
      type="button"
      class="mt-sm block w-full text-left"
      :aria-label="copy.card.open(post.authorName)"
      data-testid="feed.open"
      @click="emit('open')"
    >
      <span class="line-clamp-10 block font-serif text-callout break-words whitespace-pre-line text-ink" data-testid="feed.body">{{ post.body }}</span>
    </button>

    <FeedReactionRow
      v-if="!post.hidden"
      class="mt-md"
      :post="post"
      :reacting="reacting"
      :comments="!whole"
      @comments="emit('open')"
      @react="(emoji) => emit('react', emoji)"
      @bar="emit('bar')"
      @close-bar="emit('closeBar')"
      @reactors="emit('reactors')"
    />
  </article>
</template>
