<script setup lang="ts">
import { feedBook as copy } from '~/copy/feedBook'
import type { FeedPost } from '~/data/feed'
import { joinerNames } from '~/data/feedBook'
import { useFeedStore } from '~/stores/feed'
import { useSessionStore } from '~/stores/session'
import { startsLabel } from './time'

// A buddy-read call, „Wer liest mit?“ (r10-feed-book, idea 2). Her words come first (the card's body, drawn before this);
// then the book as a raised block (a smaller cover, the status chip, title, author, and the day it starts as a mono
// line „ab 1. November“), then the answer row: the joiners as overlapping faces with who they are in one line, and
// the one button „Ich bin dabei“, which turns into „Du bist dabei“ (a second tap takes it back). The faces open the list
// of joiners (`FeedBookHost`). On her own call there is no button: she reads anyway. A tap on the block opens the book sheet.
// The count, the faces and her part are the database's: the button waits for its answer.
const props = defineProps<{ post: FeedPost }>()
const store = useFeedStore()
const session = useSessionStore()
const book = computed(() => props.post.book!)
const busy = computed(() => store.joiningId === props.post.id)
const meId = computed(() => session.user?.id ?? null)
const faces = computed(() => book.value.joiners.slice(0, 3))
const toFace = (m: (typeof faces.value)[number]) => ({ initials: '', photo: m.avatarUrl, label: m.name ?? '' })
const line = computed(() => {
  if (book.value.joinCount === 0) return copy.buddy.nobody
  const { names, more } = joinerNames(book.value, meId.value, copy.buddy.me)
  return copy.buddy.who(names, more)
})
const day = computed(() => (book.value.startsOn ? startsLabel(book.value.startsOn) : null))
</script>

<template>
  <div data-testid="feed.bookPost" data-status="buddy">
    <button
      type="button"
      class="mt-md flex w-full gap-md rounded-md bg-fill p-ms text-left edge-faint"
      :aria-label="copy.card.openBook(book.title)"
      data-testid="feed.book"
      @click="store.openBook(post)"
    >
      <UiCover :title="book.title" :authors="book.author ? [book.author] : []" :src="book.cover" size="md" decorative />
      <span class="flex min-w-0 flex-1 flex-col justify-center gap-xs">
        <span class="eyebrow inline-flex items-center gap-xs self-start rounded-pill bg-accent-soft px-sm py-xxs text-accent-ink" data-testid="feed.bookStatus">
          <UiIcon name="people" :size="12" />
          {{ copy.status.buddy }}
        </span>
        <span class="book-title line-clamp-2 text-book-title" data-testid="feed.bookTitle">{{ book.title }}</span>
        <span v-if="book.author" class="truncate text-body text-ink-muted">{{ book.author }}</span>
        <span v-if="day" class="figures flex items-center gap-xs text-meta text-ink-faint" data-testid="feed.bookFrom">
          <UiIcon name="calendar" :size="13" />{{ copy.buddy.from(day) }}
        </span>
      </span>
    </button>

    <div class="mt-md flex flex-col gap-md">
      <button
        type="button"
        class="flex min-w-0 items-center gap-sm text-left"
        :aria-label="copy.buddy.whoLabel"
        data-testid="feed.bookJoiners"
        @click="store.openJoiners(post)"
      >
        <UiAvatarStack v-if="faces.length" :faces="faces.map(toFace)" :max="3" size="xs" class="call-faces">
          <template #face="{ index }">
            <MemberAvatar
              :member-id="faces[index]!.memberId"
              :name="faces[index]!.name"
              :photo="faces[index]!.avatarUrl"
              size="xs"
              solid
              class="ring-(length:--stroke-focus) ring-surface-raised"
            />
          </template>
        </UiAvatarStack>
        <span class="min-w-0 line-clamp-2 text-caption text-ink-muted" data-testid="feed.bookWho">{{ line }}</span>
      </button>
      <UiButton
        v-if="!post.mine && !post.hidden"
        :tone="book.joined ? 'quiet' : 'primary'"
        size="md"
        block
        :disabled="busy"
        :aria-pressed="book.joined"
        data-testid="feed.bookJoin"
        @click="store.setJoined(post, !book.joined)"
      >
        <UiIcon :name="book.joined ? 'check' : 'plus'" :size="16" bold />
        {{ busy ? copy.buddy.joinBusy : book.joined ? copy.buddy.joined : copy.buddy.join }}
      </UiButton>
    </div>
  </div>
</template>

<style scoped>
/* The faces overlap by one spacing step and sit on the raised block's colour, as before the stack. */
.call-faces {
  --avatar-stack-ring: var(--color-surface-raised);
}
.call-faces.row :deep(.face + .face) {
  margin-inline-start: calc(var(--spacing-xs) * -1);
}
</style>
