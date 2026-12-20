<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import CommunityNewSheet from '~/components/communities/CommunityNewSheet.vue'
import CommunityRow from '~/components/communities/CommunityRow.vue'
import { communities as copy } from '~/copy/communities'
import { foldText } from '~/data/chatListPure'
import type { CommunityRow as Row } from '~/data/communities'
import { useCommunityGlobeDot } from '~/composables/useCommunityGlobeDot'
import { useCommunitiesStore } from '~/stores/communities'
import { useCommunityNewStore } from '~/stores/communityNew'
import { useProfileStore } from '~/stores/profile'
import { useRealtimeStore } from '~/stores/realtime'
import { useSessionStore } from '~/stores/session'

// Communities discovery (docs/plans/chat-list-and-communities.md, C2; mock C1): placement B, a pushed screen reached
// from Friends' heading, with the profile gate (`ShellGate`) and Back to `/friends` — no tab bar. Flat list of
// public communities in the database's order (joined first, then by activity), a local folded search over title and
// description, and „Neue Community“ opening the create sheet. A joined one opens its chat; another opens the public
// preview sheet (this same screen behind it, see `pages/communities/[id].vue`). Unjoined rows also carry an outlined
// „Beitreten“ pill for a quick join. The store reads on open, on returning to the foreground and on
// `group.changed`/resync.
const store = useCommunitiesStore()
const communityNew = useCommunityNewStore()
const profile = useProfileStore()
const session = useSessionStore()
const realtime = useRealtimeStore()
const router = useRouter()

const query = ref('')
const memberId = computed(() => session.user?.id ?? profile.profile?.id ?? null)

// Opening discovery (or the preview over it) means she has seen Communities: the Friends globe's dot goes away.
const communityGlobeDot = useCommunityGlobeDot()
watch(
  memberId,
  (id) => {
    if (id) communityGlobeDot.markVisited(id)
  },
  { immediate: true },
)

watch(
  [memberId, () => profile.isComplete],
  ([id, complete]) => {
    if (id && complete) void store.load()
  },
  { immediate: true },
)

const stopLive = [
  realtime.on('group.changed', () => void store.reload()),
  realtime.on('resync', () => void store.reload()),
]
function onVisible() {
  if (document.visibilityState === 'visible' && profile.isComplete) void store.load()
}
onMounted(() => {
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('focus', onVisible)
})
onBeforeUnmount(() => {
  stopLive.forEach((stop) => stop())
  document.removeEventListener('visibilitychange', onVisible)
  window.removeEventListener('focus', onVisible)
})

const needle = computed(() => foldText(query.value))
const filtered = computed(() => {
  if (!needle.value) return store.items
  return store.items.filter(
    (row) => foldText(row.title).includes(needle.value) || foldText(row.description ?? '').includes(needle.value),
  )
})
const joinedRows = computed(() => filtered.value.filter((row) => row.joined))
const otherRows = computed(() => filtered.value.filter((row) => !row.joined))
const loading = computed(() => (store.status === 'idle' || store.status === 'loading') && !store.items.length)
const failed = computed(() => store.status === 'error' && !store.items.length)
const empty = computed(() => store.status === 'ready' && !store.items.length)
const noResults = computed(() => needle.value.length > 0 && !filtered.value.length)

function open(row: Row) {
  if (row.joined) void router.push(`/friends/${row.conversationId}`)
  else void router.push(`/communities/${row.conversationId}`)
}
function join(row: Row) {
  void store.join(row.conversationId)
}
function back() {
  void navigateTo('/friends')
}
</script>

<template>
  <div>
    <div class="bar-top">
      <div class="h-(--size-touch)" />
      <header
        class="bar-top safe-x pointer-events-none fixed inset-x-0 top-0 z-30 mx-auto max-w-(--size-max-content)"
        data-top-bar
      >
        <div class="relative flex h-(--size-touch) items-center justify-between px-inset">
          <UiRoundButton
            class="pointer-events-auto"
            icon="back"
            :label="copy.back"
            data-testid="communities.back"
            @click="back"
          />
          <h1
            class="absolute left-1/2 w-max -translate-x-1/2 text-center text-title font-medium wrap-anywhere"
            data-testid="communities.title"
          >
            {{ copy.title }}
          </h1>
          <span class="size-(--size-touch)" aria-hidden="true" />
        </div>
      </header>
    </div>
    <ShellGate kind="inbox">
      <div class="flex flex-col gap-md pt-md" data-testid="communities">
        <div class="flex min-h-(--size-touch) items-center gap-ms rounded-pill bg-fill px-inset" data-testid="communities.searchField">
          <UiIcon name="search" :size="18" class="shrink-0 text-ink-muted" aria-hidden="true" />
          <input
            v-model="query"
            type="search"
            enterkeyhint="search"
            autocomplete="off"
            :placeholder="copy.search.placeholder"
            :aria-label="copy.search.placeholder"
            class="h-(--size-touch) min-w-0 flex-1 bg-transparent text-body text-ink placeholder:text-ink-muted focus:outline-none"
            data-testid="communities.search"
          />
          <button
            v-if="query"
            type="button"
            class="flex size-(--size-touch) shrink-0 items-center justify-center rounded-pill text-ink-muted"
            :aria-label="copy.search.clear"
            :title="copy.search.clear"
            data-testid="communities.searchClear"
            @click="query = ''"
          >
            <UiIcon name="close" :size="18" aria-hidden="true" />
          </button>
        </div>

        <UiButton block size="md" data-testid="communities.create" @click="communityNew.show()">
          <UiIcon name="plus" :size="18" aria-hidden="true" />
          {{ copy.create }}
        </UiButton>

        <ErrorBanner v-if="store.actionError" data-testid="communities.actionError">{{ store.actionError }}</ErrorBanner>

        <div v-if="loading" role="status" class="flex flex-col gap-md py-md" :aria-label="copy.loading" data-testid="communities.loading">
          <div v-for="n in 3" :key="n" class="flex items-center gap-ms">
            <UiSkeleton class="size-(--size-cover-sm) rounded-pill" :wave="n" />
            <div class="flex flex-1 flex-col gap-xs">
              <UiSkeleton class="h-md w-1/3 rounded-sm" :wave="n" />
              <UiSkeleton class="h-sm w-2/3 rounded-sm" :wave="n" />
            </div>
          </div>
        </div>

        <div v-else-if="failed" class="flex flex-col gap-md py-md">
          <ErrorBanner data-testid="communities.error">{{ store.error ?? copy.loadFailed }}</ErrorBanner>
          <UiButton tone="secondary" size="md" data-testid="communities.retry" @click="store.reload()">{{ copy.retry }}</UiButton>
        </div>

        <div v-else-if="empty" class="flex flex-col gap-xs py-xl text-center" data-testid="communities.empty">
          <p class="book-title text-callout">{{ copy.empty.title }}</p>
          <p class="text-subhead text-ink-muted">{{ copy.empty.text }}</p>
        </div>

        <template v-else>
          <p v-if="noResults" class="py-md text-subhead text-ink-muted" data-testid="communities.searchNone">{{ copy.search.none }}</p>
          <template v-else>
            <section v-if="joinedRows.length" data-testid="communities.joined">
              <h2 class="eyebrow pb-xs">{{ copy.sections.joined }}</h2>
              <ul class="flex flex-col gap-xs">
                <CommunityRow v-for="row in joinedRows" :key="row.conversationId" :row="row" @open="open(row)" @join="join(row)" />
              </ul>
            </section>
            <section v-if="otherRows.length" data-testid="communities.discover">
              <h2 class="eyebrow pb-xs">{{ copy.sections.discover }}</h2>
              <ul class="flex flex-col gap-xs">
                <CommunityRow v-for="row in otherRows" :key="row.conversationId" :row="row" @open="open(row)" @join="join(row)" />
              </ul>
            </section>
          </template>
        </template>
      </div>
    </ShellGate>
    <CommunityNewSheet />
  </div>
</template>
