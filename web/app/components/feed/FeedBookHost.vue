<script setup lang="ts">
import { buddyRead as buddyCopy } from '~/copy/buddyRead'
import { feedBook as copy } from '~/copy/feedBook'
import { bookOfPost } from '~/data/feed'
import { useBuddyReadStore } from '~/stores/buddyRead'
import { useFeedStore } from '~/stores/feed'
import { useSessionStore } from '~/stores/session'
import { chatStateOf, inviteesOf } from './callChat'

// What a book post opens over the Feed, mounted once by `FeedHost` like its other sheets: the book sheet (the profile's
// `BookSheet`: cover, Klappentext, „In <App> öffnen“), the passage large over its blurred cover with „Zum Buch“, and
// the list of those who joined a buddy read, with the call's group chat under it (the same states as the card). The state
// is the store's (`bookFor`, `quoteFor`, `joinersFor`); the author's „Gruppenchat erstellen?“ is asked here for card and sheet.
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

// „Buddy-Read: 22 Kapitel“ (G12): a member of the call's group gets a row to the buddy read made for this call.
const buddy = useBuddyReadStore()
const inGroup = computed(() => chatState.value === 'in' || chatState.value === 'authorOpen')
const groupId = computed(() => livePost.value?.book?.groupId ?? null)
watch(
  () => (joinersOpen.value && inGroup.value ? groupId.value : null),
  (conversation) => {
    if (conversation) void buddy.loadList(conversation)
  },
  { immediate: true },
)
const callRead = computed(() => (groupId.value && livePost.value ? (buddy.lists[groupId.value]?.find((r) => r.sourceId === livePost.value!.id) ?? null) : null))
function openBuddyRead() {
  if (!callRead.value || !groupId.value) return
  store.closeJoiners()
  void router.push(`/friends/${groupId.value}/lesen/${callRead.value.id}`)
}

// The call as the store holds it now (the sheet's snapshot goes stale after a join or a creation).
const livePost = computed(() => store.postById(call.value?.id) ?? call.value)
const chatState = computed(() => (livePost.value ? chatStateOf(livePost.value) : 'none'))
const invitees = computed(() => {
  if (!livePost.value) return { names: [] as string[], more: 0 }
  return inviteesOf(livePost.value)
})
const invites = computed(() => copy.chat.invites(invitees.value.names, invitees.value.more))

async function toChat(conversation: string | null) {
  if (!conversation) return
  store.closeJoiners()
  await router.push(`/friends/${conversation}`)
}
function openChat() {
  const id = livePost.value?.book?.groupId
  if (id) void toChat(id)
}
async function joinChat() {
  if (livePost.value) await toChat(await store.joinGroup(livePost.value))
}

// „Gruppenchat erstellen?“: one question for the card's button and the sheet's.
const createOpen = computed({
  get: () => store.createAskFor !== null,
  set: (open: boolean) => !open && store.closeCreateAsk(),
})
const createPost = ref(store.createAskFor)
watch(() => store.createAskFor, (next) => next && (createPost.value = next))
const createInvites = computed(() => {
  const { names, more } = createPost.value ? inviteesOf(createPost.value) : { names: [] as string[], more: 0 }
  return copy.chat.invites(names, more)
})
async function confirmCreate() {
  const post = store.createAskFor
  store.closeCreateAsk()
  if (post) await toChat(await store.createGroup(post))
}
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
        <FeedBookJoinerList v-else-if="store.joiners.length > 0" :joiners="store.joiners" :me-id="meId" @member="openMember" />
        <p v-else class="text-caption text-ink-muted">{{ copy.buddy.nobody }}</p>
        <FeedBookChat
          v-if="livePost?.book"
          variant="sheet"
          :state="chatState"
          :busy="store.chatBusyId === livePost.id"
          :invites="invites"
          :author-name="livePost.authorName.split(/\s+/)[0] ?? livePost.authorName"
          :joined="livePost.book.joined"
          :group-exists="livePost.book.groupId !== null"
          @create="store.askCreate(livePost)"
          @join="joinChat"
          @open="openChat"
        />
        <UiRowGroup v-if="callRead && inGroup">
          <UiRow as="button" icon="read" chevron :label="buddyCopy.call.row(callRead.chapterCount)" data-testid="feed.joinersBuddyRead" @click="openBuddyRead" />
        </UiRowGroup>
      </div>
    </UiSheet>

    <UiConfirm
      v-model:open="createOpen"
      tone="primary"
      :title="copy.createAsk.title"
      :text="copy.createAsk.text(createInvites)"
      :action="copy.createAsk.action"
      testid="feed.createChatAsk"
      @confirm="confirmCreate"
    />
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
