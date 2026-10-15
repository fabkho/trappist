<script setup lang="ts">
import { feedBook as copy } from '~/copy/feedBook'
import { bookOfPost } from '~/data/feed'
import { useFeedStore } from '~/stores/feed'
import { useSessionStore } from '~/stores/session'

// What a book post opens over the Feed, mounted once by `FeedHost` like its other sheets: the book sheet (the profile's
// `BookSheet`: cover, Klappentext, „In <App> öffnen“), the passage large over its blurred cover with „Zum Buch“, and
// the list of those who joined a buddy read. The state is the store's (`bookFor`, `quoteFor`, `joinersFor`).
const store = useFeedStore()
const session = useSessionStore()
const router = useRouter()
const route = useRoute()

// A sheet keeps its content through the exit motion.
const book = ref(store.bookFor)
const quote = ref(store.quoteFor)
const call = ref(store.joinersFor)
watch(() => store.bookFor, (next) => next && (book.value = next))
watch(() => store.quoteFor, (next) => next && (quote.value = next))
watch(() => store.joinersFor, (next) => next && (call.value = next))

const bookOpen = computed({
  get: () => store.bookFor !== null,
  set: (open: boolean) => !open && store.closeBook(),
})
const quoteOpen = computed({
  get: () => store.quoteFor !== null,
  set: (open: boolean) => !open && store.closeQuote(),
})
const joinersOpen = computed({
  get: () => store.joinersFor !== null,
  set: (open: boolean) => !open && store.closeJoiners(),
})

function toBook() {
  const post = store.quoteFor
  store.closeQuote()
  if (post) store.openBook(post)
}

const meId = computed(() => session.user?.id ?? null)
function openMember(id: string) {
  store.closeJoiners()
  // The member sheet opens over the page she is on (`?mitglied=`), as for a face on a card.
  void router.replace({ query: { ...route.query, mitglied: id } })
}
</script>

<template>
  <div>
    <ProfileBookSheet v-if="book?.book" v-model:open="bookOpen" :book="bookOfPost(book.book)" />

    <UiSheet v-model:open="quoteOpen" :title="copy.quote.title" :action="copy.quote.done" :cancel="false" testid="feed.quoteSheet" @action="quoteOpen = false">
      <div v-if="quote?.book" class="flex flex-col gap-lg">
        <div class="ground relative overflow-hidden rounded-lg">
          <img v-if="quote.book.cover" :src="quote.book.cover" alt="" class="blurred absolute inset-0 size-full object-cover" draggable="false" />
          <span class="veil absolute inset-0" aria-hidden="true" />
          <div class="relative flex flex-col gap-lg px-inset py-xl">
            <UiIcon name="quote" :size="28" class="text-accent" />
            <p class="font-serif text-title leading-snug break-words italic text-ink" data-testid="feed.quoteLarge">{{ quote.book.quote }}</p>
            <p class="figures text-caption text-ink-muted">{{ copy.quote.cite(quote.book.author, quote.book.title, quote.book.quotePage) }}</p>
          </div>
        </div>
        <UiButton block tone="secondary" data-testid="feed.quoteToBook" @click="toBook">{{ copy.quote.toBook }}</UiButton>
      </div>
    </UiSheet>

    <UiSheet v-model:open="joinersOpen" :title="copy.joiners.title" :action="copy.joiners.done" :cancel="false" testid="feed.joinersSheet" @action="joinersOpen = false">
      <div v-if="call?.book" class="flex flex-col gap-md">
        <div class="flex items-center gap-ms">
          <UiCover :title="call.book.title" :authors="call.book.author ? [call.book.author] : []" :src="call.book.cover" size="xs" decorative />
          <div class="flex min-w-0 flex-col gap-xxs">
            <span class="book-title text-callout">{{ call.book.title }}</span>
            <span class="figures text-meta text-ink-faint" data-testid="feed.joinersCount">{{ copy.joiners.count(store.joiners.length) }}</span>
          </div>
        </div>
        <UiSkeleton v-if="store.joinersStatus === 'loading'" class="h-(--size-empty-art) rounded-lg" role="status" :aria-label="copy.joiners.loading" />
        <template v-else-if="store.joinersStatus === 'error'">
          <ErrorBanner data-testid="feed.joinersError">{{ copy.joiners.failed }}</ErrorBanner>
          <UiButton tone="secondary" size="md" data-testid="feed.joinersRetry" @click="call && store.openJoiners(call)">{{ copy.joiners.retry }}</UiButton>
        </template>
        <UiRowGroup v-else-if="store.joiners.length > 0" data-testid="feed.joinersList">
          <UiRow
            v-for="m in store.joiners"
            :key="m.memberId"
            as="button"
            :label="m.memberId === meId ? copy.buddy.me : m.name"
            :aria-label="copy.joiners.face(m.name)"
            chevron
            data-testid="feed.joiner"
            @click="openMember(m.memberId)"
          >
            <template #lead><MemberAvatar :member-id="m.memberId" :name="m.name" :photo="m.avatarUrl" size="sm" /></template>
          </UiRow>
        </UiRowGroup>
        <p v-else class="text-caption text-ink-muted">{{ copy.buddy.nobody }}</p>
        <p class="rounded-md bg-fill px-md py-sm text-caption text-ink-muted">{{ copy.joiners.chatSoon }}</p>
      </div>
    </UiSheet>
  </div>
</template>

<style scoped>
.blurred {
  transform: scale(1.4);
  filter: blur(var(--blur-halo)) saturate(1.5);
}

.veil {
  background: color-mix(in srgb, var(--color-surface-raised) 72%, transparent);
}

.ground {
  box-shadow: inset 0 0 0 var(--stroke-hairline) var(--color-hairline);
}
</style>
