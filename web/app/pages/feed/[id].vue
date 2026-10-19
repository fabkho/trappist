<script setup lang="ts">
import { firstName } from '~/components/orga/format'
import { feed as copy } from '~/copy/feed'
import { shell } from '~/copy/shell'
import { FEED_COMMENT_MAX, type FeedComment } from '~/data/feed'
import type { ReactionEmoji } from '~/data/reactions'
import { GIF_FEEDS, TOPIC_QUERIES, type GifFeed, type GifItem } from '~/data/klipy'
import { chat as chatCopy } from '~/copy/chat'
import { useChatStore } from '~/stores/chat'
import { useFeedStore } from '~/stores/feed'
import { useProfileStore } from '~/stores/profile'
import { useRealtimeStore } from '~/stores/realtime'

// One post on a page of its own (docs/plans/feed.md: `/feed/<id>`, pushed from the Feed; where a push notification
// lands) with its comments (wave F2; mock d1). Polls are commentable like every post: nothing here asks for the kind.
//
// The screen is the chat's (friends/[id].vue): it is fixed, its bottom on the keyboard (`--keyboard-inset`), the page
// scrolls under round glass buttons and a veil, and the comment bar is the chat's composer (`UiComposer`, `compact`:
// the glass capsule floating where the tab bar floats, the round send button; no tab bar on this screen, as in a
// chat). „Antwort an Dana ×“ / „Kommentar bearbeiten ×“ is the pill above the capsule, where the chat has Foto and GIF.
// Dragging the page closes the keyboard, as in the chat. A post she may not read is the same screen as one that is gone:
// nothing tells her which.
definePageMeta({ layout: false })
useHead({ title: shell.tabs.feed })

const store = useFeedStore()
const profile = useProfileStore()
const realtime = useRealtimeStore()
const route = useRoute()
const router = useRouter()

const id = computed(() => String(route.params.id))
watch(
  [id, () => profile.isComplete],
  ([postId, complete]) => {
    if (!complete) return
    void store.loadDetail(postId)
    void store.loadComments(postId)
  },
  { immediate: true },
)

const post = computed(() => (store.detail?.id === id.value ? store.detail : null))
const gone = computed(() => store.detailStatus === 'error' && !post.value)
/** The Orga hid it: nothing new goes under it. */
const closed = computed(() => post.value?.hidden === true)

// Live: a comment under this post, a drop in the channel or a return to the app reads it again.
const stopLive = [
  realtime.on('feed.comment', (event) => store.applyCommentEvent(event)),
  realtime.on('resync', () => {
    if (post.value) void store.loadComments(id.value)
  }),
]
function onVisible() {
  if (document.visibilityState === 'visible' && post.value) void store.loadComments(id.value)
}
onMounted(() => document.addEventListener('visibilitychange', onVisible))

function onPointerDown(event: PointerEvent) {
  if (store.reactingId && !(event.target as Element | null)?.closest('[data-reaction-zone]')) store.closeBar()
}
onMounted(() => document.addEventListener('pointerdown', onPointerDown, true))
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPointerDown, true)
  document.removeEventListener('visibilitychange', onVisible)
  for (const off of stopLive) off()
  store.closeBar()
})

function openMember(memberId: string) {
  void router.replace({ query: { ...route.query, mitglied: memberId } })
}
function back() {
  void navigateTo('/feed')
}

// -------------------------------------------------------------------- comments

/** The threads whose replies are all open (the others show the first one and „n weitere Antworten“). */
const open = ref(new Set<string>())
const FOLDED_REPLIES = 1
function replies(c: FeedComment) {
  return open.value.has(c.id) ? c.replies : c.replies.slice(0, FOLDED_REPLIES)
}
function more(c: FeedComment) {
  return open.value.has(c.id) ? 0 : Math.max(0, c.replies.length - FOLDED_REPLIES)
}
function expand(commentId: string) {
  open.value = new Set(open.value).add(commentId)
}

const composer = useTemplateRef<{ focus: () => void; blur: () => void }>('composer')
const scroller = useTemplateRef<HTMLElement>('scroller')

const text = computed({
  get: () => store.commenter.text,
  set: (value: string) => store.setCommentText(value),
})
const note = computed(() => {
  if (store.commenter.editing) return copy.comments.bar.editing
  if (store.commenter.replying) return copy.comments.bar.replyingTo(firstName(store.commenter.replying.name) || store.commenter.replying.name)
  return null
})
const noteLabel = computed(() => (store.commenter.editing ? copy.comments.bar.cancelEdit : copy.comments.bar.cancelReply))
const placeholder = computed(() => (store.commenter.replying ? copy.comments.bar.replyPlaceholder : copy.comments.bar.placeholder))

function dismissNote() {
  if (store.commenter.editing) store.cancelEditComment()
  else store.cancelReply()
}

// Answering or changing a comment puts the cursor in the bar.
watch(
  () => [store.commenter.replying, store.commenter.editing] as const,
  ([replying, editing]) => {
    if (replying || editing) void nextTick(() => composer.value?.focus())
  },
)

// A GIF from the chat's picker (wave F3): one chip on the bar, the same sheet.
const chatStore = useChatStore()
// The base's GIF picker takes the provider and its chips as props (KLIPY: `data/klipy.ts`).
const gifFeeds = GIF_FEEDS.map((key) => ({ key, label: chatCopy.gifPicker.feeds[key], query: key === 'trending' ? '' : TOPIC_QUERIES[key] }))
const searchGifs = (q: string, page: number, feed: string) => chatStore.gifs(q, page, feed as GifFeed)
const gifOpen = ref(false)
async function sendGif(gif: GifItem, q: string) {
  const before = store.commenter.replying
  if (!(await store.sendGifComment(id.value, gif, q))) return
  if (before) expand(before.parentId)
  else void nextTick(() => scroller.value?.scrollTo({ top: scroller.value.scrollHeight, behavior: 'smooth' }))
}

async function send() {
  const before = store.commenter.replying
  const wasEdit = store.commenter.editing !== null
  if (!(await store.sendComment(id.value))) return
  if (before) expand(before.parentId)
  // A new top-level comment is at the end: show it.
  if (!before && !wasEdit) void nextTick(() => scroller.value?.scrollTo({ top: scroller.value.scrollHeight, behavior: 'smooth' }))
}

// ------------------------------------------------------------------- keyboard

const { shown: keyboardShown } = useKeyboardViewport(() => true, { pin: true })

// Dragging or wheeling the page closes the keyboard, as in the chat (a tap, or a finger that wobbles, is no drag).
const DRAG_PX = 10
let touchStartY: number | null = null
function onTouchStart(event: TouchEvent) {
  touchStartY = event.touches[0]?.clientY ?? null
}
function onTouchMove(event: TouchEvent) {
  if (store.reactingId) store.closeBar()
  const y = event.touches[0]?.clientY
  if (touchStartY === null || y === undefined || Math.abs(y - touchStartY) < DRAG_PX) return
  composer.value?.blur()
}
function onWheel() {
  if (store.reactingId) store.closeBar()
  composer.value?.blur()
}

/** A field of the screen has the keyboard: the bar drops the home indicator's room. */
const typing = ref(false)
const keyboardUp = computed(() => typing.value && keyboardShown.value)
function onFocusChange() {
  const active = document.activeElement
  typing.value = active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement
}
onMounted(() => {
  document.addEventListener('focusin', onFocusChange)
  document.addEventListener('focusout', onFocusChange)
})
onBeforeUnmount(() => {
  document.removeEventListener('focusin', onFocusChange)
  document.removeEventListener('focusout', onFocusChange)
})

// The bar's height is measured: the page ends above it.
const dock = useTemplateRef<HTMLElement>('dock')
const dockHeight = ref(0)
let dockWatcher: ResizeObserver | null = null
watch(dock, (el) => {
  dockWatcher?.disconnect()
  dockWatcher = null
  if (!el || typeof ResizeObserver === 'undefined') return
  dockWatcher = new ResizeObserver(() => (dockHeight.value = el.offsetHeight))
  dockWatcher.observe(el)
  dockHeight.value = el.offsetHeight
})
onBeforeUnmount(() => dockWatcher?.disconnect())
const frame = computed(() => (dockHeight.value ? { '--feed-dock': `${dockHeight.value}px` } : {}))
</script>

<template>
  <div class="feed-screen" :style="frame" :data-keyboard="keyboardUp || undefined" data-testid="feed.detail" :data-status="store.detailStatus">
    <div
      ref="scroller"
      class="list"
      data-testid="feed.detailList"
      @touchstart.passive="onTouchStart"
      @touchmove.passive="onTouchMove"
      @wheel.passive="onWheel"
    >
      <div class="safe-x mx-auto max-w-(--size-max-content) page">
        <div class="px-screen pt-lg">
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
                :voting="store.votingId === post.id"
                @vote="(ids: string[]) => store.vote(post!, ids)"
                @voters="store.openVoters(post!)"
                @member="openMember(post.authorId)"
                @menu="store.openMenu(post)"
                @bar="store.openBar(post.id)"
                @close-bar="store.closeBar()"
                @react="(emoji: ReactionEmoji) => store.react(post!, emoji)"
                @reactors="store.openReactors(post)"
              />

              <!-- Kommentare: one list, replies one level in -->
              <section class="pt-lg" aria-labelledby="feed-comments" data-testid="feed.comments" :data-status="store.commentsStatus">
                <h2 id="feed-comments" class="eyebrow pb-xs" data-testid="feed.commentsHeading">
                  {{ post.commentCount > 0 ? copy.comments.heading(post.commentCount) : copy.comments.headingNone }}
                </h2>

                <div v-if="store.commentsStatus === 'loading'" class="flex flex-col gap-sm pt-sm" role="status" :aria-label="copy.comments.loading">
                  <UiSkeleton class="h-(--size-row) rounded-md" />
                  <UiSkeleton class="h-(--size-row) rounded-md" :wave="1" />
                </div>
                <div v-else-if="store.commentsStatus === 'error'" class="flex flex-col gap-sm pt-sm">
                  <ErrorBanner data-testid="feed.commentsError">{{ store.commentsError }}</ErrorBanner>
                  <UiButton tone="secondary" size="md" data-testid="feed.commentsRetry" @click="store.loadComments(id)">
                    {{ copy.comments.retry }}
                  </UiButton>
                </div>
                <p v-else-if="store.comments.length === 0" class="py-md text-body text-ink-muted" data-testid="feed.commentsEmpty">
                  {{ copy.comments.empty }}
                </p>
                <ol v-else class="flex flex-col" data-testid="feed.commentList">
                  <template v-for="c in store.comments" :key="c.id">
                    <FeedCommentItem
                      :comment="c"
                      @member="c.authorId && openMember(c.authorId)"
                      @reply="store.startReply(c)"
                      @menu="store.openCommentMenu(c)"
                    />
                    <FeedCommentItem
                      v-for="r in replies(c)"
                      :key="r.id"
                      reply
                      :comment="r"
                      @member="r.authorId && openMember(r.authorId)"
                      @reply="store.startReply(r)"
                      @menu="store.openCommentMenu(r)"
                    />
                    <li v-if="more(c) > 0" class="ml-xl" data-testid="feed.moreRepliesRow">
                      <button
                        type="button"
                        class="flex h-(--size-touch) items-center gap-sm text-footnote font-medium text-ink-faint"
                        data-testid="feed.moreReplies"
                        @click="expand(c.id)"
                      >
                        <span class="h-(--stroke-hairline) w-lg bg-ink-ghost" aria-hidden="true" />
                        {{ copy.comments.moreReplies(more(c)) }}
                      </button>
                    </li>
                  </template>
                </ol>
              </section>
            </template>
          </ShellGate>
        </div>
      </div>
    </div>

    <div class="veil" aria-hidden="true" />
    <!-- Under the bar the page disappears: the glass blurs what is behind it, this takes the rest. -->
    <div class="floor" aria-hidden="true" />

    <!-- The comment bar floats where Libellus floats its palette and its tab bar. -->
    <div v-if="post" ref="dock" class="dock float-bottom">
      <div class="mx-auto max-w-(--size-max-content)">
        <p v-if="store.commenter.error" class="commentError" role="alert" data-testid="feed.commentError">{{ store.commenter.error }}</p>
        <p v-if="closed" class="closedNote glass edge" role="status" data-testid="feed.commentsClosed">{{ copy.comments.bar.closed }}</p>
        <UiComposer
          v-else
          ref="composer"
          v-model="text"
          compact
          testid="feed.comment"
          :max="FEED_COMMENT_MAX"
          :label="copy.comments.bar.label"
          :placeholder="placeholder"
          :note="note"
          :note-label="noteLabel"
          :gifs="chatStore.gifsConfigured && !store.commenter.editing"
          @gif="gifOpen = true"
          @send="send"
          @dismiss-note="dismissNote"
        />
      </div>
    </div>

    <UiGifPicker v-model:open="gifOpen" :search="searchGifs" :feeds="gifFeeds" :placeholder="chatCopy.gifPicker.placeholder" @pick="sendGif">
      <template #attribution><p class="text-caption text-ink-muted" data-testid="chat.klipyMark">{{ chatCopy.gifPicker.powered }}</p></template>
    </UiGifPicker>
    <FeedHost />
    <MemberSheetHost />
  </div>
</template>

<style scoped>
.feed-screen {
  /* The bar's height until it is measured: the capsule and the pill above it. */
  --feed-dock: calc(var(--size-composer) + var(--size-touch));
  position: fixed;
  top: 0;
  right: 0;
  bottom: var(--keyboard-inset, 0px);
  left: 0;
  background: var(--color-surface);
}
/* The keyboard takes the home indicator's room: the capsule sits right on it. */
.feed-screen[data-keyboard] {
  --float-bottom: var(--spacing-sm);
}
/* iOS 26's form accessory bar is counted as keyboard: under the screen the page colour goes on (as in the chat). */
.feed-screen[data-keyboard]::after {
  position: absolute;
  top: 100%;
  right: 0;
  left: 0;
  height: calc(var(--size-touch) * 3);
  background: var(--color-surface);
  content: '';
  pointer-events: none;
}

.list {
  position: absolute;
  inset: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  touch-action: manipulation;
}
/* The room the floating bar needs belongs to the content itself: a scroller's own bottom padding is not always
   scrollable (WebKit). */
.page {
  min-height: calc(100% + 1px);
  padding-bottom: calc(var(--float-bottom) + var(--feed-dock) + var(--spacing-xl));
}

/* Solid room colour behind the status bar, fading out under the buttons. */
.veil {
  position: absolute;
  top: 0;
  right: 0;
  left: 0;
  z-index: 20;
  height: calc(var(--bar-top) + var(--size-touch) + var(--spacing-md));
  background: linear-gradient(to bottom, var(--color-surface) calc(var(--bar-top) + var(--size-touch)), transparent);
  pointer-events: none;
}

.floor {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 25;
  height: calc(var(--float-bottom) + var(--feed-dock) + var(--spacing-md));
  background: linear-gradient(to top, var(--color-surface) calc(100% - var(--spacing-md)), transparent);
  pointer-events: none;
}

.dock {
  position: absolute;
  right: calc(var(--safe-area-right) + var(--spacing-ms));
  left: calc(var(--safe-area-left) + var(--spacing-ms));
  z-index: 30;
  /* Chrome that does not scroll takes no pan (a drag on it would pan the window with the keyboard up). */
  touch-action: none;
}
.commentError {
  margin: 0 0 var(--spacing-sm);
  text-align: center;
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  color: var(--color-error);
}
.closedNote {
  margin: 0;
  padding: var(--spacing-ms) var(--spacing-md);
  border-radius: var(--radius-xl);
  text-align: center;
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  color: var(--color-ink-muted);
  box-shadow: var(--shadow-palette);
}
</style>
