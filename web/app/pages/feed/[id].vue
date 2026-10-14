<script setup lang="ts">
import { feed as copy } from '~/copy/feed'
import { shell } from '~/copy/shell'
import type { ReactionEmoji } from '~/data/reactions'
import { useFeedStore } from '~/stores/feed'
import { useProfileStore } from '~/stores/profile'

// One post on a page of its own (docs/plans/feed.md: `/feed/<id>`, pushed from the Feed; where a push notification will
// land, wave F2): the same card, whole, under a back button. Comments come with wave F2. A post she may not read is the
// same screen as one that is gone: nothing tells her which.
definePageMeta({ layout: 'tabs' })
useHead({ title: shell.tabs.feed })

const store = useFeedStore()
const profile = useProfileStore()
const route = useRoute()
const router = useRouter()

const id = computed(() => String(route.params.id))
watch(
  [id, () => profile.isComplete],
  ([postId, complete]) => {
    if (complete) void store.loadDetail(postId)
  },
  { immediate: true },
)

const post = computed(() => (store.detail?.id === id.value ? store.detail : null))
const gone = computed(() => store.detailStatus === 'error' && !post.value)

function onPointerDown(event: PointerEvent) {
  if (store.reactingId && !(event.target as Element | null)?.closest('[data-reaction-zone]')) store.closeBar()
}
onMounted(() => document.addEventListener('pointerdown', onPointerDown, true))
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPointerDown, true)
  store.closeBar()
})

function openMember(memberId: string) {
  void router.replace({ query: { ...route.query, mitglied: memberId } })
}
function back() {
  void navigateTo('/feed')
}
</script>

<template>
  <div data-testid="feed.detail" :data-status="store.detailStatus">
    <UiTopBar :back-label="copy.detail.back" back-testid="feed.back" @back="back" />

    <ShellGate kind="feed">
      <header class="pt-bar pb-md">
        <h1 class="text-large-title" data-testid="feed.detailTitle">{{ copy.detail.title }}</h1>
      </header>

      <UiSkeleton v-if="!post && !gone" class="h-(--size-empty-art) rounded-lg" role="status" :aria-label="copy.loading" />

      <div v-else-if="gone" class="pt-lg" data-testid="feed.gone">
        <UiEmptyState screen="feedGone" compact :title="copy.detail.gone.title" :text="copy.detail.gone.text">
          <UiButton size="md" data-testid="feed.toFeed" @click="back">{{ copy.detail.gone.toFeed }}</UiButton>
        </UiEmptyState>
      </div>

      <template v-else-if="post">
        <ErrorBanner v-if="store.actionError" class="mb-md" data-testid="feed.actionError">{{ store.actionError }}</ErrorBanner>
        <FeedPostCard
          whole
          :post="post"
          :reacting="store.reactingId === post.id"
          @member="openMember(post.authorId)"
          @menu="store.openMenu(post)"
          @bar="store.openBar(post.id)"
          @close-bar="store.closeBar()"
          @react="(emoji: ReactionEmoji) => store.react(post!, emoji)"
          @reactors="store.openReactors(post)"
        />
      </template>
    </ShellGate>

    <FeedHost />
  </div>
</template>
