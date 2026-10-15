<script setup lang="ts">
import { eyebrowDay } from '~/components/orga/format'
import { feed as copy } from '~/copy/feed'
import { shell } from '~/copy/shell'
import type { FeedFilter, FeedPost } from '~/data/feed'
import type { ReactionEmoji } from '~/data/reactions'
import { useFeedStore } from '~/stores/feed'
import { useProfileStore } from '~/stores/profile'
import { useRealtimeStore } from '~/stores/realtime'
import { useSessionStore } from '~/stores/session'

// The Feed (docs/plans/feed.md, wave F1; the tab between Friends and Profil): the head as Friends and the Orga carry
// theirs (the date in mono over the large title, the round pencil to write), „Alle“ / „Nur Freunde“ as the layer's
// segmented control, the pinned announcement on Libellus' lit card, then the posts as cards, newest first, a page
// at a time (a sentinel under the last one). A new post of somebody else raises a pill „Neue Beiträge“; nothing is
// inserted under her thumb. Everything it opens (composer, menu, questions) is `FeedHost`. An unfinished profile sees
// the locked state (ShellGate). Test ids: `feed.*`.
definePageMeta({ layout: 'tabs' })
useHead({ title: shell.tabs.feed })

const store = useFeedStore()
const session = useSessionStore()
const profile = useProfileStore()
const realtime = useRealtimeStore()
const router = useRouter()
const route = useRoute()

const memberId = computed(() => session.user?.id ?? profile.profile?.id ?? null)

// Coming here shows what is already known and reads again quietly; a profile that is only just completed opens it too.
watch(
  [memberId, () => profile.isComplete],
  ([id, complete]) => {
    if (id && complete) void store.open(id)
  },
  { immediate: true },
)

// The announcement is seen once it is on screen.
watch(
  () => [store.status, store.pinned?.id] as const,
  ([status]) => {
    if (status === 'ready') store.markPinnedSeen()
  },
  { immediate: true },
)

// Live: a pill for new posts; a drop in the channel or a return to the app reads again.
const stopLive = [
  realtime.on('feed.new', (event) => store.applyEvent(event)),
  realtime.on('resync', () => store.resync()),
]
// The live channel's resync is the read on a return (stores/realtime.ts); this one only covers a session without
// it and is skipped while the last read is fresh (r10).
function onVisible() {
  if (document.visibilityState === 'visible') store.resync({ force: false })
}
onMounted(() => document.addEventListener('visibilitychange', onVisible))

// The capsule closes on a tap anywhere but on its own zone.
function onPointerDown(event: PointerEvent) {
  if (store.reactingId && !(event.target as Element | null)?.closest('[data-reaction-zone]')) store.closeBar()
}
onMounted(() => document.addEventListener('pointerdown', onPointerDown, true))

// The next page when the sentinel under the last post comes into view.
const sentinel = useTemplateRef<HTMLElement>('sentinel')
let observer: IntersectionObserver | null = null
onMounted(() => {
  if (typeof IntersectionObserver === 'undefined') return
  observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && void store.loadMore(), {
    rootMargin: '0px 0px 400px 0px',
  })
})
watch(sentinel, (el, before) => {
  if (before) observer?.unobserve(before)
  if (el) observer?.observe(el)
})
onBeforeUnmount(() => {
  stopLive.forEach((stop) => stop())
  observer?.disconnect()
  document.removeEventListener('visibilitychange', onVisible)
  document.removeEventListener('pointerdown', onPointerDown, true)
  store.closeBar()
})

// ------------------------------------------------------------------ the states

const loading = computed(() => store.status === 'idle' || (store.status === 'loading' && store.posts.length === 0 && !store.pinned))
const failed = computed(() => store.status === 'error' && store.posts.length === 0)
const empty = computed(() => store.status === 'ready' && store.posts.length === 0 && !store.pinned)

const filterModel = computed<FeedFilter>({
  get: () => store.filter,
  set: (next) => void store.setFilter(next),
})
const FILTERS = [
  { value: 'all', label: copy.filter.all },
  { value: 'friends', label: copy.filter.friends },
] as const

const now = ref(new Date())

// -------------------------------------------------------------------- actions

function openMember(id: string) {
  void router.replace({ query: { ...route.query, mitglied: id } })
}
function openPost(post: FeedPost) {
  void router.push(`/feed/${post.id}`)
}
function react(post: FeedPost, emoji: ReactionEmoji) {
  void store.react(post, emoji)
}
async function showNew() {
  await store.showNew()
  window.scrollTo({ top: 0, behavior: 'smooth' })
}
</script>

<template>
  <div class="bar-top" data-testid="feed.screen" :data-status="store.status">
    <ShellGate kind="feed">
      <header class="flex items-end justify-between gap-md pb-bar">
        <div class="flex min-w-0 flex-col gap-sm">
          <p class="eyebrow" data-testid="feed.date">{{ eyebrowDay(now) }}</p>
          <h1 class="truncate text-large-title" data-testid="feed.title">{{ copy.title }}</h1>
        </div>
        <button
          type="button"
          class="flex size-(--size-button-md) shrink-0 items-center justify-center rounded-pill bg-ink text-on-ink shadow-button"
          :aria-label="copy.compose"
          data-testid="feed.compose"
          @click="store.openComposer()"
        >
          <UiIcon name="pencil" :size="20" bold />
        </button>
      </header>

      <UiSegmented v-model="filterModel" :options="FILTERS" :label="copy.filter.label" testid="feed.filter">
        <template #option="{ option }">
          <span class="inline-flex items-center gap-xs">
            <UiIcon v-if="option.value === 'friends'" name="people" :size="15" />
            {{ option.label }}
          </span>
        </template>
      </UiSegmented>

      <!-- The pill: new posts of others, a tap reads page 1. -->
      <Transition name="feed-pill">
        <button
          v-if="store.newPosts"
          type="button"
          class="glass edge fixed left-1/2 z-30 -translate-x-1/2 rounded-pill px-md py-sm text-subhead font-medium text-ink shadow-float top-[calc(var(--bar-top)+var(--spacing-sm))]"
          data-testid="feed.new"
          @click="showNew"
        >
          <UiIcon name="down" :size="15" class="-mt-xxs inline rotate-180" /> {{ copy.newPosts }}
        </button>
      </Transition>

      <ErrorBanner v-if="store.actionError" class="mt-md" data-testid="feed.actionError">{{ store.actionError }}</ErrorBanner>

      <div v-if="loading" class="mt-md flex flex-col gap-md" role="status" :aria-label="copy.loading" data-testid="feed.skeleton">
        <UiSkeleton v-for="n in 3" :key="n" class="h-(--size-empty-art) rounded-lg" :wave="n * 0.12" />
      </div>

      <div v-else-if="failed" class="mt-md flex flex-col gap-md">
        <ErrorBanner data-testid="feed.error">{{ store.error ?? copy.loadFailed }}</ErrorBanner>
        <UiButton tone="secondary" size="md" data-testid="feed.retry" @click="store.load()">{{ copy.retry }}</UiButton>
      </div>

      <div v-else-if="empty" class="pt-lg" data-testid="feed.emptyState">
        <UiEmptyState
          screen="feed"
          compact
          :title="store.filter === 'friends' ? copy.empty.friends.title : copy.empty.all.title"
          :text="store.filter === 'friends' ? copy.empty.friends.text : copy.empty.all.text"
        >
          <UiButton size="md" data-testid="feed.emptyCompose" @click="store.openComposer()">{{ copy.empty.write }}</UiButton>
        </UiEmptyState>
      </div>

      <UiListMotion v-else class="mt-md flex flex-col gap-md" data-testid="feed.list">
        <FeedPinnedCard
          v-if="store.pinned && !store.pinned.poll"
          :key="`pinned-${store.pinned.id}`"
          :post="store.pinned"
          :reacting="store.reactingId === store.pinned.id"
          @open="openPost(store.pinned)"
          @member="openMember(store.pinned.authorId)"
          @menu="store.openMenu(store.pinned)"
          @bar="store.openBar(store.pinned.id)"
          @close-bar="store.closeBar()"
          @react="(emoji) => react(store.pinned!, emoji)"
          @reactors="store.openReactors(store.pinned)"
        />
        <!-- A pinned poll has no headline to light: it is drawn as the poll card it is, first in the list. -->
        <FeedPostCard
          v-if="store.pinned?.poll"
          :key="`pinned-${store.pinned.id}`"
          :post="store.pinned"
          :reacting="store.reactingId === store.pinned.id"
          :voting="store.votingId === store.pinned.id"
          @vote="(ids) => store.vote(store.pinned!, ids)"
          @voters="store.openVoters(store.pinned!)"
          @open="openPost(store.pinned!)"
          @member="openMember(store.pinned.authorId)"
          @menu="store.openMenu(store.pinned)"
          @bar="store.openBar(store.pinned.id)"
          @close-bar="store.closeBar()"
          @react="(emoji) => react(store.pinned!, emoji)"
          @reactors="store.openReactors(store.pinned)"
        />
        <FeedPostCard
          v-for="post in store.posts"
          :key="post.id"
          :post="post"
          :reacting="store.reactingId === post.id"
          :voting="store.votingId === post.id"
          @vote="(ids) => store.vote(post, ids)"
          @voters="store.openVoters(post)"
          @open="openPost(post)"
          @member="openMember(post.authorId)"
          @menu="store.openMenu(post)"
          @bar="store.openBar(post.id)"
          @close-bar="store.closeBar()"
          @react="(emoji) => react(post, emoji)"
          @reactors="store.openReactors(post)"
        />
      </UiListMotion>

      <!-- Under the list: the sentinel for the next page, a refused page's retry, or the end. -->
      <div v-if="store.status === 'ready' && store.posts.length > 0" class="flex min-h-(--size-touch) items-center justify-center pt-md">
        <div v-if="store.hasMore" ref="sentinel" class="h-px w-full" aria-hidden="true" data-testid="feed.sentinel" />
        <template v-if="store.hasMore">
          <UiSkeleton v-if="store.loadingMore" class="h-(--size-button-sm) w-1/3 rounded-pill" role="status" :aria-label="copy.loading" />
          <UiButton v-else-if="store.moreError" tone="quiet" size="sm" data-testid="feed.moreRetry" @click="store.loadMore()">
            {{ copy.moreRetry }}
          </UiButton>
        </template>
        <p v-else class="text-caption text-ink-faint" data-testid="feed.end">{{ copy.end }}</p>
      </div>
    </ShellGate>

    <FeedHost />
  </div>
</template>

<style scoped>
.feed-pill-enter-active {
  transition:
    opacity var(--duration-standard) var(--ease-standard),
    translate var(--duration-standard) var(--ease-standard);
}
.feed-pill-leave-active {
  transition: opacity var(--duration-exit) var(--ease-exit);
}
.feed-pill-enter-from {
  opacity: 0;
  translate: -50% calc(-1 * var(--spacing-md));
}
.feed-pill-leave-to {
  opacity: 0;
}
</style>
