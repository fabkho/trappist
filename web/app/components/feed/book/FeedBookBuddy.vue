<script setup lang="ts">
import { feedBook } from '~/copy/feedBook'
import type { FeedPost } from '~/data/feed'
import { MEMBERS, type MockBook, type MockMember } from './mock'

// Idea 2 · „Wer liest mit?“ (a buddy-read call). The call is the book (a smaller cover, title, author) with the date
// it starts as a mono chip, her words, then the answer row: the joiners as overlapping faces with who they are in one
// line, and the one button „Ich bin dabei“, which turns into „Du bist dabei“ (a second tap takes it back). A tap on
// the faces opens the list of joiners (a sheet: face, name, a row to the profile); later it can start a group chat from
// there. A tap on the cover and the title opens the book sheet.
const props = withDefaults(
  defineProps<{
    post: FeedPost
    book: MockBook
    from: string
    body?: string
    joiners: MockMember[]
    shelf?: 'sub' | 'top' | null
    sheet?: 'book' | 'joiners' | null
    joined?: boolean
  }>(),
  { body: '', shelf: null, sheet: null, joined: false },
)
const bookOpen = ref(props.sheet === 'book')
const joinersOpen = ref(props.sheet === 'joiners')
const me = ref(props.joined)
const ME: MockMember = { id: 'm-me', name: 'Du' }

const all = computed(() => (me.value ? [ME, ...props.joiners] : props.joiners))
const faces = computed(() => all.value.slice(0, 3))
const shown = computed(() => all.value.slice(0, 2))
const line = computed(() => {
  if (all.value.length === 0) return feedBook.buddy.nobody
  const names = shown.value.map((m) => (m.id === 'm-me' ? 'Du' : m.name.split(' ')[0]!))
  return feedBook.buddy.who(names, all.value.length - shown.value.length)
})
void MEMBERS
</script>

<template>
  <FeedBookFrame :post="post" :shelf="shelf">
    <p v-if="body" class="mt-sm font-serif text-callout break-words whitespace-pre-line text-ink" data-testid="feed.body">{{ body }}</p>

    <button
      type="button"
      class="mt-md flex w-full gap-md rounded-md bg-fill p-ms text-left edge-faint"
      :aria-label="`${feedBook.tap.book}: ${book.title}`"
      data-testid="feed.book"
      @click="bookOpen = true"
    >
      <UiCover :title="book.title" :authors="[book.author!]" :src="book.cover" size="md" decorative />
      <span class="flex min-w-0 flex-1 flex-col justify-center gap-xs">
        <span class="eyebrow inline-flex items-center gap-xs self-start rounded-pill bg-accent-soft px-sm py-xxs text-accent-ink">
          <UiIcon name="people" :size="12" />
          {{ feedBook.status.buddy }}
        </span>
        <span class="book-title line-clamp-2 text-book-title">{{ book.title }}</span>
        <span class="truncate text-body text-ink-muted">{{ book.author }}</span>
        <span class="figures flex items-center gap-xs text-meta text-ink-faint" data-testid="feed.buddyFrom">
          <UiIcon name="calendar" :size="13" />{{ feedBook.buddy.from(from) }}
        </span>
      </span>
    </button>

    <div class="mt-md flex flex-col gap-md">
      <button
        type="button"
        class="flex min-w-0 items-center gap-sm text-left"
        :aria-label="feedBook.buddy.sheetTitle"
        data-testid="feed.buddyJoiners"
        @click="joinersOpen = true"
      >
        <span v-if="faces.length" class="flex shrink-0 -space-x-xs">
          <MemberAvatar v-for="m in faces" :key="m.id" :member-id="m.id" :name="m.name" size="xs" solid class="ring-(length:--stroke-focus) ring-surface-raised" />
        </span>
        <span class="min-w-0 text-caption text-ink-muted" :class="faces.length ? 'line-clamp-2' : ''">{{ line }}</span>
      </button>
      <UiButton
        :tone="me ? 'quiet' : 'primary'"
        size="md"
        block
        :aria-pressed="me"
        data-testid="feed.buddyJoin"
        @click="me = !me"
      >
        <UiIcon :name="me ? 'check' : 'plus'" :size="16" bold />
        {{ me ? feedBook.buddy.joined : feedBook.buddy.join }}
      </UiButton>
    </div>

    <ProfileBookSheet v-model:open="bookOpen" :book="book" />

    <UiSheet v-model:open="joinersOpen" :title="feedBook.buddy.sheetTitle" :action="'Fertig'" :cancel="false" testid="feed.joinersSheet" @action="joinersOpen = false">
      <div class="flex flex-col gap-md">
        <div class="flex items-center gap-ms">
          <UiCover :title="book.title" :authors="[book.author!]" :src="book.cover" size="xs" decorative />
          <div class="flex min-w-0 flex-col gap-xxs">
            <span class="book-title text-callout">{{ book.title }}</span>
            <span class="figures text-meta text-ink-faint">{{ feedBook.buddy.from(from) }} · {{ feedBook.buddy.sheetCount(all.length) }}</span>
          </div>
        </div>
        <UiRowGroup>
          <UiRow v-for="m in all" :key="m.id" as="button" :label="m.name" chevron>
            <template #lead><MemberAvatar :member-id="m.id" :name="m.name" size="sm" /></template>
          </UiRow>
        </UiRowGroup>
        <p class="rounded-md bg-fill px-md py-sm text-caption text-ink-muted" data-testid="feed.buddyChatSoon">
          <UiIcon name="chat" :size="14" class="-mt-xxs mr-xs inline" />{{ feedBook.buddy.chatSoon }}
        </p>
      </div>
    </UiSheet>
  </FeedBookFrame>
</template>
