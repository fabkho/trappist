<script setup lang="ts">
import { chat } from '~/copy/chat'
import { member as memberCopy } from '~/copy/member'
import { timeline, type TimelineRow } from '~/components/chat/timeline'
import type { GifItem } from '~/data/chat'
import { useChatStore, type ChatItem } from '~/stores/chat'

// One conversation (#16, #17; prototype "Inbox · Chat"; docs/parity.md, Chat).
// A pushed screen without the tab bar: the inline head (back, her face, her
// name in the serif italic — both open her profile sheet via `?mitglied=`), the
// offline line when there is no connection, the thread with the newest at the
// bottom, and the composer. Everything it shows and does is the chat store's.
//
// The keyboard (iOS): the screen is fixed to the *visual* viewport, so when the
// keyboard comes up the screen is as tall as what is left above it, the
// composer sits right on the keyboard and the thread keeps its newest message
// in view; with the keyboard up, the composer drops the home indicator's room.
//
// A conversation whose member deleted her account (`info.departed`, #21) is
// read-only: her face is a neutral one that opens nothing, her lines are
// signed "Gelöschtes Mitglied", and a quiet line takes the composer's place.
definePageMeta({ layout: false })

const route = useRoute()
const router = useRouter()
const store = useChatStore()

const id = computed(() => String(route.params.id))
useHead(() => ({ title: chat.title(store.info?.name ?? null) }))

watch(id, (next) => void store.open(next), { immediate: true })
onBeforeUnmount(() => store.close())

const draft = computed({
  get: () => store.drafts[id.value] ?? '',
  set: (value: string) => (store.drafts[id.value] = value),
})

// "Heute" turns into "Gestern" at midnight with the screen open.
const now = ref(new Date())
let clock: ReturnType<typeof setInterval> | undefined
onMounted(() => (clock = setInterval(() => (now.value = new Date()), 60_000)))
onBeforeUnmount(() => clearInterval(clock))

const rows = computed(() => timeline(store.items, now.value, (item) => item.key))

/** A message right under one from the same person sits closer to it. */
function follows(index: number): boolean {
  const row = rows.value[index]
  const before = rows.value[index - 1]
  if (!row || row.type !== 'item' || !before || before.type !== 'item') return false
  return before.item.kind !== 'system' && row.item.kind !== 'system' && before.item.mine === row.item.mine
}
const itemOf = (row: TimelineRow<ChatItem>) => (row.type === 'item' ? row.item : null)

// ------------------------------------------------------------------ head

function openProfile() {
  const memberId = store.info?.memberId
  if (memberId) void router.replace({ query: { ...route.query, mitglied: memberId } })
}

// ---------------------------------------------------------------- scroll

const scroller = ref<HTMLElement | null>(null)
/** The thread is at its newest: new messages keep it there. */
let stick = true

function atBottom(el: HTMLElement) {
  return el.scrollHeight - el.scrollTop - el.clientHeight < 64
}
function toBottom() {
  const el = scroller.value
  if (el) el.scrollTop = el.scrollHeight
}

async function older() {
  const el = scroller.value
  if (!el) return
  const fromBottom = el.scrollHeight - el.scrollTop
  const added = await store.loadOlder()
  if (!added) return
  await nextTick()
  // The page above came in; what she was reading stays where it was.
  el.scrollTop = el.scrollHeight - fromBottom
}

function onScroll() {
  const el = scroller.value
  if (!el) return
  stick = atBottom(el)
  if (el.scrollTop < 160 && store.thread?.hasMore && store.olderStatus === 'idle') void older()
}

// New at the bottom: stay at the newest if she was there, or if it is hers.
watch(
  () => [store.items.length, store.items.at(-1)?.key, store.status] as const,
  (_, previous) => {
    const last = store.items.at(-1)
    const first = previous?.[2] !== 'ready' && store.status === 'ready'
    if (first || stick || (last?.mine && last.key !== previous?.[1])) {
      stick = true
      toBottom()
    }
  },
  { flush: 'post' },
)

// ------------------------------------------------------ visual viewport

const viewport = reactive({ height: 0, top: 0, keyboard: false })

function measure() {
  const v = window.visualViewport
  const height = v ? v.height : window.innerHeight
  const top = v ? v.offsetTop : 0
  const layout = document.documentElement.clientHeight
  const typing = document.activeElement instanceof HTMLTextAreaElement || document.activeElement instanceof HTMLInputElement
  const keepBottom = stick
  viewport.height = height
  viewport.top = top
  viewport.keyboard = typing && layout - height > 120
  if (keepBottom) void nextTick(toBottom)
}

const frame = computed(() =>
  viewport.height > 0 ? { height: `${viewport.height}px`, transform: `translateY(${viewport.top}px)` } : undefined,
)

// ----------------------------------------------------------- visibility

function onVisibility() {
  store.setVisible(document.visibilityState === 'visible')
}

onMounted(() => {
  measure()
  window.visualViewport?.addEventListener('resize', measure)
  window.visualViewport?.addEventListener('scroll', measure)
  window.addEventListener('resize', measure)
  document.addEventListener('focusin', measure)
  document.addEventListener('focusout', measure)
  document.addEventListener('visibilitychange', onVisibility)
  onVisibility()
})
onBeforeUnmount(() => {
  window.visualViewport?.removeEventListener('resize', measure)
  window.visualViewport?.removeEventListener('scroll', measure)
  window.removeEventListener('resize', measure)
  document.removeEventListener('focusin', measure)
  document.removeEventListener('focusout', measure)
  document.removeEventListener('visibilitychange', onVisibility)
  store.setVisible(false)
})

// --------------------------------------------------------------- actions

function send() {
  if (store.send(draft.value)) {
    draft.value = ''
    stick = true
  }
}

const phoneOpen = ref(false)

// ------------------------------------------------------- photos and GIFs

const gifOpen = ref(false)
/** Why a picked photo could not be sent (shown over the composer until the next try). */
const mediaError = ref<string | null>(null)

async function sendPhoto(file: File) {
  mediaError.value = null
  mediaError.value = await store.sendPhoto(file)
}

function openGifs() {
  mediaError.value = null
  gifOpen.value = true
}

function sendGif(gif: GifItem, preview: string | null) {
  store.sendGif(gif, preview)
}

// Her own picture sent: the thread goes to the newest.
watch(
  () => store.sentAt,
  () => {
    stick = true
    void nextTick(toBottom)
  },
)

const viewing = ref<ChatItem | null>(null)
const viewingLabel = computed(() =>
  viewing.value?.media?.kind === 'gif' ? chat.media.gif(viewing.value.mine) : chat.media.photo(!!viewing.value?.mine),
)
</script>

<template>
  <div
    class="chat-screen fixed inset-x-0 top-0 flex h-dvh flex-col bg-surface"
    :style="frame"
    :data-keyboard="viewport.keyboard || undefined"
    data-testid="chat.screen"
    :data-status="store.status"
  >
    <!-- Head: back, her face and name (both open her profile). -->
    <header class="chat-head shrink-0 border-b-(length:--stroke-hairline) border-outline/60 bg-surface" data-testid="chat.head">
      <div class="mx-auto flex max-w-(--size-max-content) items-center gap-xs">
        <NuxtLink
          to="/inbox"
          :aria-label="chat.back"
          class="flex size-(--size-touch) shrink-0 items-center justify-center text-ink focus-visible:outline-2 focus-visible:outline-accent"
          data-testid="chat.back"
        >
          <ShellIcon name="chevronLeft" />
        </NuxtLink>
        <!-- She deleted her account (#21): no profile to open, a neutral face. -->
        <span v-if="store.info?.departed" class="flex min-h-(--size-touch) min-w-0 items-center gap-sm pr-sm" data-testid="chat.profile" data-departed="true">
          <AppAvatar :member-id="null" :name="store.info.name" size="sm" />
          <span class="truncate font-serif text-heading font-medium text-ink-muted italic" data-testid="chat.name">{{ store.info.name }}</span>
        </span>
        <button
          v-else-if="store.info"
          type="button"
          class="flex min-h-(--size-touch) min-w-0 items-center gap-sm pr-sm focus-visible:outline-2 focus-visible:outline-accent"
          :aria-label="chat.openProfile(store.info.isHost ? `${store.info.name}, ${memberCopy.host}` : store.info.name)"
          data-testid="chat.profile"
          @click="openProfile"
        >
          <AppAvatar :member-id="store.info.memberId" :name="store.info.name" :photo="store.info.avatarUrl ?? undefined" size="sm" />
          <span class="truncate font-serif text-heading font-medium text-ink italic" data-testid="chat.name">{{ store.info.name }}</span>
          <MemberHostBadge v-if="store.info.isHost" />
        </button>
        <span v-else class="flex items-center gap-sm" aria-hidden="true">
          <span class="size-(--size-avatar-sm) rounded-pill bg-surface-high" />
          <span class="h-md w-xxl rounded-sm bg-surface-high" />
        </span>
        <!-- The ⋯ menu (block, report); not in a conversation whose member left. -->
        <SafetyMenuButton
          v-if="store.info?.memberId && !store.info.departed"
          :member-id="store.info.memberId"
          :name="store.info.name"
          :conversation-id="id"
          class="ml-auto"
          data-testid="chat.menu"
        />
      </div>
    </header>

    <!-- No connection: one quiet line under the head. -->
    <Transition name="chat-offline">
      <p
        v-if="store.offline"
        class="shrink-0 bg-surface-container px-md py-sm text-center text-caption text-ink-muted"
        role="status"
        data-testid="chat.offline"
      >
        {{ chat.offline }}
      </p>
    </Transition>

    <!-- The thread. -->
    <div
      ref="scroller"
      class="min-h-0 flex-1 overflow-y-auto overscroll-contain"
      data-testid="chat.list"
      @scroll.passive="onScroll"
    >
      <div v-if="store.status === 'loading'" class="mx-auto flex min-h-full max-w-(--size-max-content) flex-col justify-end gap-sm px-md py-md" role="status" :aria-label="chat.loading" data-testid="chat.loading">
        <span class="h-xxl w-3/5 rounded-bubble bg-surface-low" />
        <span class="h-xxl w-1/2 self-end rounded-bubble bg-surface-high" />
        <span class="h-xxl w-2/3 rounded-bubble bg-surface-low" />
      </div>

      <div v-else-if="store.status === 'unavailable'" class="mx-auto max-w-(--size-max-content)" data-testid="chat.unavailable">
        <ShellEmptyState icon="inbox" :title="store.error ?? ''" :text="chat.unavailable.text">
          <AppButton :block="false" data-testid="chat.toInbox" @click="router.replace('/inbox')">{{ chat.unavailable.back }}</AppButton>
        </ShellEmptyState>
      </div>

      <div v-else-if="store.status === 'error'" class="mx-auto flex max-w-(--size-max-content) flex-col gap-md px-md py-xl" data-testid="chat.loadError">
        <ErrorBanner>{{ store.error }}</ErrorBanner>
        <AppButton tone="secondary" data-testid="chat.reload" @click="store.open(id)">{{ chat.loadFailed.retry }}</AppButton>
      </div>

      <ol
        v-else-if="store.status === 'ready'"
        class="mx-auto flex min-h-full max-w-(--size-max-content) flex-col justify-end px-md pt-sm pb-md"
        :aria-label="chat.title(store.info?.name ?? null)"
        data-testid="chat.thread"
      >
        <li v-if="store.thread?.hasMore || store.olderStatus !== 'idle'" class="flex justify-center py-sm" data-testid="chat.older">
          <button
            v-if="store.olderStatus === 'error'"
            type="button"
            class="min-h-(--size-touch) text-caption text-accent"
            data-testid="chat.olderRetry"
            @click="older"
          >
            {{ chat.olderFailed }} {{ chat.olderRetry }}
          </button>
          <span v-else class="text-caption text-ink-faint" role="status">{{ chat.olderLoading }}</span>
        </li>
        <template v-for="(row, index) in rows" :key="row.key">
          <li v-if="row.type === 'day'" class="pt-md pb-xs text-center text-caption text-ink-faint" data-testid="chat.day">
            {{ row.label }}
          </li>
          <li v-else :class="follows(index) ? 'pt-xs' : 'pt-sm'">
            <ChatMessage
              :item="itemOf(row)!"
              :read="row.key === store.readKey"
              :fresh="store.fresh.has(row.key)"
              :signed="!follows(index)"
              @retry="store.retry"
              @open="viewing = $event"
            />
          </li>
        </template>
      </ol>
    </div>

    <!-- Read-only once she deleted her account (#21): one quiet line instead of the composer. -->
    <footer
      v-if="store.status === 'ready' && store.info?.departed"
      class="chat-composer shrink-0 border-t-(length:--stroke-hairline) border-outline/60 bg-surface px-md pt-sm"
      data-testid="chat.readOnly"
    >
      <p class="mx-auto max-w-(--size-max-content) py-xs text-center text-caption text-ink-muted" role="status">
        {{ chat.departed.readOnly }}
      </p>
    </footer>
    <template v-else-if="store.status === 'ready'">
      <p
        v-if="mediaError"
        class="shrink-0 bg-surface px-md pt-sm text-center text-caption text-error"
        role="alert"
        data-testid="chat.mediaError"
      >
        {{ mediaError }}
      </p>
      <ChatComposer
        v-model="draft"
        @send="send"
        @share-phone="phoneOpen = true"
        @photo="sendPhoto"
        @gif="openGifs"
      />
    </template>

    <ChatPhoneSheet v-model:open="phoneOpen" />
    <ChatGifPicker v-model:open="gifOpen" @pick="sendGif" />
    <ChatMediaViewer :url="viewing?.media?.url ?? null" :label="viewingLabel" @close="viewing = null" />
    <MemberSheetHost />
  </div>
</template>

<style>
.chat-head {
  padding-top: env(safe-area-inset-top);
  padding-left: calc(env(safe-area-inset-left) + var(--spacing-xs));
  padding-right: calc(env(safe-area-inset-right) + var(--spacing-md));
}

/* The offline line comes and goes with a crossfade (docs/MOTION.md). */
.chat-offline-enter-active {
  transition: opacity var(--duration-standard) var(--ease-standard);
}
.chat-offline-leave-active {
  transition: opacity var(--duration-exit) var(--ease-exit);
}
.chat-offline-enter-from,
.chat-offline-leave-to {
  opacity: 0;
}
</style>
