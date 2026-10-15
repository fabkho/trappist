<script setup lang="ts">
import { chat } from '~/copy/chat'
import { andSentence, reasonSentence, sentenceParts, matching as matchingCopy } from '~/copy/matching'
import { member as memberCopy } from '~/copy/member'
import { safety as safetyCopy } from '~/copy/safety'
import { quoteName, quotePreview } from '~/components/chat/reply'
import { timeline, type TimelineRow } from '~/components/chat/timeline'
import type { ReactionEmoji } from '~/data/chat'
import type { PreparedVoice } from '~/data/chatVoice'
import type { GifItem } from '~/data/klipy'
import { coverFrom, reasonBook, type Reason } from '~/data/matching'
import type { MemberProfile } from '~/data/members'
import { useVoicePlayer } from '~/composables/useVoicePlayer'
import { durationToken, prefersReducedMotion } from '#ui/utils/motion'
import { useChatStore, type ChatItem, type ItemQuote } from '~/stores/chat'
import { useProfileStore } from '~/stores/profile'
import { useSafetyStore } from '~/stores/safety'

// One conversation (#16, #17; docs/parity.md, Chat) in layout C: Libellus'
// chrome over one long page. Libellus knows no chat, so the screen is built out
// of what it has — a pushed screen's chrome (UiTopBar's round glass buttons), a
// book page's head and the search palette's query row:
//
// * The thread fills the screen and scrolls under round glass buttons: back on
//   the left (up to Friends, never back through history), the ⋯ (block,
//   report) on the right, with a thin veil behind them so a status bar stays
//   legible. Once the head is scrolled away her name takes the middle of the
//   bar, as Libellus' top bar shows a title; it opens her profile sheet
//   (`?mitglied=`).
// * The beginning of the conversation is a book page's head: her face large,
//   her name, one mono line ("Freiburg · seit 27. Sep."), and „Was euch
//   verbindet“ (`shared_with()`) with the cover of the book you share. The
//   host's conversation keeps a quieter head: she is there for the weekend.
// * The composer is the palette's query row: a glass capsule floating at the
//   bottom (ChatComposer), with Foto, GIF and Nummer teilen floating above it (and the microphone in place of send while the field is empty);
//   they fold away while the field has the keyboard. The thread ends behind the
//   composer and under the bar: opaque `floor` and `veil`, so no bubble shows
//   through the gaps between the glass (r8).
// * Bubbles (docs/DESIGN.md §6): hers a raised paper card, mine ink with on-ink
//   type, the small corner only on the last message of a run (`ChatMessage`
//   `endsRun`, decided here by `follows`). The marks under them are set in the
//   thread's scoped CSS below.
//
// The keyboard: the screen is fixed, its bottom on the keyboard
// (`--keyboard-inset`, the UI layer's useKeyboardViewport; Chrome on Android
// resizes the page itself and the inset reads 0), so when the keyboard comes up
// the screen is as tall as what is left above it, the composer sits right on
// the keyboard and the thread keeps its newest message in view; with the
// keyboard up, the composer drops the home indicator's room. Only the keyboard
// moves the screen, never a scroll: the thread is the one thing that scrolls,
// the window is held still (`pin`: iOS would pan it to the composer, or with a
// drag on the chrome, and a screen following that pan trails behind it), and
// the chrome that does not scroll takes no pan gestures (`touch-action`).
// Dragging or wheeling the thread closes the keyboard, as in iMessage.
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

// ------------------------------------------------------------- the top bar

function openProfile() {
  const memberId = store.info?.memberId
  if (memberId) void router.replace({ query: { ...route.query, mitglied: memberId } })
}

/** Up to Friends, the chat's parent, never back through history. */
function back() {
  void navigateTo('/friends')
}

const safety = useSafetyStore()
/** The ⋯: block or report her, this conversation going along with a report. */
function openMenu() {
  const info = store.info
  if (!info?.memberId) return
  safety.start({ memberId: info.memberId, name: info.name, conversationId: id.value })
}

// ------------------------------------------------------------------- head

/** The head stands above the first message, once the beginning of the conversation is there. */
const headShown = computed(() => view.value === 'ready' && !!store.info && !store.thread?.hasMore)

/** Since when the two write: the day of the first message ("27. Sep.", with the year when not this one). */
const since = computed(() => {
  if (store.thread?.hasMore) return null
  const first = store.items[0]
  if (!first) return null
  const at = new Date(first.createdAt)
  const day = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' }).format(at)
  return at.getFullYear() === now.value.getFullYear() ? day : `${day} ${at.getFullYear()}`
})

// Her profile, for her town and her books, and what the two share (the store
// keeps them per member). The host's conversation keeps a quieter head, so it
// asks for nothing more.
watch(
  () => [store.info?.memberId, store.info?.departed, store.info?.isHost] as const,
  ([memberId, departed, isHost]) => {
    if (memberId && !departed) void store.loadCompanion(memberId, !!isHost)
  },
  { immediate: true },
)
const companion = computed(() => (store.info?.memberId ? (store.companions[store.info.memberId] ?? null) : null))
const her = computed<MemberProfile | null>(() => companion.value?.profile ?? null)
const shared = computed<Reason[]>(() => companion.value?.shared ?? [])

/**
 * The screen as it shows: the thread waits for the head's data (her town, what
 * connects you) while the head is part of it, so the head appears once, in its
 * final shape, where its placeholder stood, and nothing moves after it (the
 * owner, test round 2). A conversation that begins further back shows at once.
 */
const view = computed(() => {
  if (store.status !== 'ready') return store.status
  const info = store.info
  if (!info || store.thread?.hasMore || !info.memberId || info.departed) return 'ready'
  return companion.value ? 'ready' : 'loading'
})

/** The mono line under her name: where she lives, and since when you write. */
const headMeta = computed(() => {
  const parts = [her.value?.city ?? null]
  if (!store.info?.isHost && since.value) parts.push(chat.since(since.value))
  return parts.filter(Boolean).join(' · ')
})

const profile = useProfileStore()

/** „Was euch verbindet“: the strongest reason (its title in the serif), the next run on, the book's cover. */
const bond = computed(() => {
  const reasons = shared.value.filter((r) => r.kind !== 'spark').slice(0, 2)
  if (!reasons[0] || store.info?.isHost) return null
  const mine = profile.profile
  const hers = her.value
  const about = reasons.map(reasonBook).find(Boolean) ?? null
  return {
    lead: sentenceParts(reasonSentence(reasons[0])),
    more: reasons[1] ? andSentence(reasons[1]) : null,
    book: about
      ? {
          ...about,
          cover: coverFrom(
            about.title,
            hers ? hers.topBooks : [],
            hers ? hers.hateBooks : [],
            hers ? hers.more.subBooks : [],
            mine ? mine.topBooks : [],
            mine ? mine.hateBooks : [],
            mine ? mine.more.subBooks : [],
          ),
        }
      : null,
  }
})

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

/**
 * Scrolls the thread a little further up (it keeps what she was reading where it was); resolves
 * true when a page came in, so a quote's jump can page until its message is there.
 */
async function older(): Promise<boolean> {
  const el = scroller.value
  if (!el) return false
  const fromBottom = el.scrollHeight - el.scrollTop
  const added = await store.loadOlder()
  if (!added) return false
  await nextTick()
  // The page above came in; what she was reading stays where it was.
  el.scrollTop = el.scrollHeight - fromBottom
  return true
}

/** The thread's height as last seen: a scroll that comes with a new height is the browser's, not hers. */
let listHeight = 0

function onScroll() {
  const el = scroller.value
  if (!el) return
  // The keyboard changed the thread's height and the browser moved it along
  // (Chrome's scroll anchoring fires this before the resize is observed): she
  // stays where she was, at the newest if she was there.
  if (el.clientHeight !== listHeight) {
    listHeight = el.clientHeight
    if (stick) return toBottom()
  }
  stick = atBottom(el)
  if (el.scrollTop < 160 && store.thread?.hasMore && store.olderStatus === 'idle') void older()
}

// New at the bottom: stay at the newest if she was there, or if it is hers.
watch(
  () => [store.items.length, store.items.at(-1)?.key, view.value] as const,
  (_, previous) => {
    const last = store.items.at(-1)
    const first = previous?.[2] !== 'ready' && view.value === 'ready'
    if (first || stick || (last?.mine && last.key !== previous?.[1])) {
      stick = true
      toBottom()
    }
  },
  { flush: 'post' },
)

/** The head is out of sight: her name takes the middle of the top bar. */
const head = ref<HTMLElement | null>(null)
const headOnScreen = ref(true)
let headWatcher: IntersectionObserver | null = null
watch(head, (el) => {
  headWatcher?.disconnect()
  headWatcher = null
  // A head that just came is taken as seen until the observer says otherwise: no flash of the title.
  headOnScreen.value = !!el
  if (!el || typeof IntersectionObserver === 'undefined') return
  headWatcher = new IntersectionObserver((entries) => (headOnScreen.value = entries[0]?.isIntersecting ?? false), {
    root: scroller.value,
    rootMargin: '-72px 0px 0px 0px',
  })
  headWatcher.observe(el)
})
onBeforeUnmount(() => headWatcher?.disconnect())

const titleShown = computed(() => view.value === 'ready' && !!store.info && !(headShown.value && headOnScreen.value))

// The head grows a little later than the rest (her town and what connects you
// are fetched): as long as she is at the newest message, the thread stays
// there while that happens, so a late card never pushes the newest away.
const threadEl = ref<HTMLElement | null>(null)
let threadWatcher: ResizeObserver | null = null
let threadHeight = 0
watch(threadEl, (el) => {
  threadWatcher?.disconnect()
  threadWatcher = null
  threadHeight = 0
  if (!el || typeof ResizeObserver === 'undefined') return
  threadWatcher = new ResizeObserver(() => {
    const list = scroller.value
    if (!list) return
    const height = list.scrollHeight
    const grew = Math.max(0, height - threadHeight)
    threadHeight = height
    if (!stick && height - list.scrollTop - list.clientHeight - grew >= 64) return
    stick = true
    toBottom()
  })
  threadWatcher.observe(el)
})
onBeforeUnmount(() => threadWatcher?.disconnect())

// The floating composer is as tall as it is (it grows with her text): the
// thread keeps that much room below its last message, so nothing ever hides
// under the glass.
const dock = ref<HTMLElement | null>(null)
const dockHeight = ref(0)
let dockWatcher: ResizeObserver | null = null
watch(dock, (el) => {
  dockWatcher?.disconnect()
  dockWatcher = null
  if (!el || typeof ResizeObserver === 'undefined') return
  dockWatcher = new ResizeObserver(() => {
    dockHeight.value = el.offsetHeight
    if (stick) void nextTick(toBottom)
  })
  dockWatcher.observe(el)
  dockHeight.value = el.offsetHeight
})
onBeforeUnmount(() => dockWatcher?.disconnect())

// ------------------------------------------------------------- keyboard

const { shown: keyboardShown } = useKeyboardViewport(() => true, { pin: true })
const composer = useTemplateRef<{ focus: () => void; blur: () => void }>('composer')

// Her dragging or wheeling the thread closes the keyboard, as in iMessage: the thread gets the room
// back and the newest message stays where it is. Only a finger or a wheel does it — the thread moving
// itself to the newest (`toBottom`, the keyboard resizing it) raises neither event — and a tap, or a
// finger that wobbles, is no drag (`DRAG_PX`). While a voice message is recorded the composer
// refuses (ChatComposer `blur`). Closing the reaction bar rides on the same events.
const DRAG_PX = 10
let touchStartY: number | null = null
function onThreadTouchStart(event: TouchEvent) {
  touchStartY = event.touches[0]?.clientY ?? null
}
function onThreadTouchMove(event: TouchEvent) {
  if (reactingKey.value) closeReactions()
  const y = event.touches[0]?.clientY
  if (touchStartY === null || y === undefined || Math.abs(y - touchStartY) < DRAG_PX) return
  composer.value?.blur()
}
function onThreadWheel() {
  if (reactingKey.value) closeReactions()
  composer.value?.blur()
}

/** A field of the screen has the keyboard: the composer drops the home indicator's room. */
const typing = ref(false)
const keyboardUp = computed(() => typing.value && keyboardShown.value)

function onFocusChange() {
  const active = document.activeElement
  typing.value = active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement
}

// The thread got shorter or taller (the keyboard came or went: on iOS the inset
// above, on Android the page itself): the newest message stays in view if she was there.
let listWatcher: ResizeObserver | null = null
watch(scroller, (el) => {
  listWatcher?.disconnect()
  listWatcher = null
  if (!el || typeof ResizeObserver === 'undefined') return
  listWatcher = new ResizeObserver(() => {
    listHeight = el.clientHeight
    if (stick) toBottom()
  })
  listWatcher.observe(el)
})
onBeforeUnmount(() => listWatcher?.disconnect())

const frame = computed(() => (dockHeight.value ? { '--chat-dock': `${dockHeight.value}px` } : {}))

// ----------------------------------------------------------- visibility

function onVisibility() {
  store.setVisible(document.visibilityState === 'visible')
}

onMounted(() => {
  onFocusChange()
  document.addEventListener('focusin', onFocusChange)
  document.addEventListener('focusout', onFocusChange)
  document.addEventListener('visibilitychange', onVisibility)
  onVisibility()
})
onBeforeUnmount(() => {
  document.removeEventListener('focusin', onFocusChange)
  document.removeEventListener('focusout', onFocusChange)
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
// Her stored number is asked for while the chat opens, so "Nummer teilen" opens
// straight on its step and its field can take the keyboard in the same tap.
watch(
  () => view.value === 'ready' && !!store.info && !store.info.departed,
  (ready) => ready && void store.loadOwnPhone(),
  { immediate: true },
)

// ------------------------------------------------------- photos and GIFs

const gifOpen = ref(false)
/** Why a picked photo could not be sent (shown over the composer until the next try). */
const mediaError = ref<string | null>(null)

async function sendPhoto(file: File) {
  mediaError.value = null
  mediaError.value = await store.sendPhoto(file)
}

/** A finished recording from the composer: shown at once, uploaded, posted (`store.sendVoice`). */
function sendVoice(voice: PreparedVoice) {
  mediaError.value = store.sendVoice(voice)
}

// Leaving the chat silences the voice message that is playing.
const voicePlayer = useVoicePlayer()
onBeforeUnmount(() => voicePlayer.stop())

function openGifs() {
  mediaError.value = null
  gifOpen.value = true
}

function sendGif(gif: GifItem, q: string) {
  store.sendGif(gif, q)
}

// Her own picture sent: the thread goes to the newest.
watch(
  () => store.sentAt,
  () => {
    stick = true
    void nextTick(toBottom)
  },
)

// ------------------------------------------------------------- answering

/**
 * Answering one message (owner's round r10, as in WhatsApp). The store holds the
 * message she answers (the composer's quote bar and the next send take it); here
 * is what needs the screen: the ✕ puts the focus back in the field, and a tap on
 * a quote finds the original in the thread — paging it in when it is older than
 * what she has loaded — and lights it up for a moment (docs/MOTION.md, "Quote").
 */
const replyingTo = computed<ItemQuote | null>(() => {
  const item = store.replyingTo
  if (!item) return null
  return {
    id: item.id,
    mine: item.mine,
    name: quoteName(item.mine, store.info?.name ?? ''),
    preview: quotePreview(item),
  }
})

/** The swipe on a bubble, or the bar's „Antworten“: she answers that message. */
function startReply(key: string) {
  const item = store.items.find((one) => one.key === key)
  if (!item || !store.startReply(item)) return
  // She is about to write: the field takes the keyboard, as in WhatsApp.
  void nextTick(() => composer.value?.focus())
}

/** The bubble of a message, once it is in the thread (`data-id` is the message's own id). */
function messageElement(id: string): HTMLElement | null {
  return scroller.value?.querySelector<HTMLElement>(`[data-testid="chat.message"][data-id="${id}"]`) ?? null
}

/** How long the ring stays on the message a quote jumped to: the animation's own length (`gentle`),
 *  held for a moment longer so it is still there when the smooth scroll lands. */
const HIGHLIGHT_MS = durationToken('gentle') * 3
/** The message a quote just jumped to: it wears the accent ring for a moment. */
const highlightId = ref<string | null>(null)
let highlightTimer: ReturnType<typeof setTimeout> | undefined

/** A tap on the quote inside a bubble: find the message it names and light it up. */
async function openQuote(id: string) {
  let element = messageElement(id)
  // An old answer may quote a message that is further back than the page she has.
  for (let page = 0; !element && store.thread?.hasMore && page < 5; page++) {
    if (!(await older())) break
    element = messageElement(id)
  }
  if (!element) return
  closeReactions()
  element.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  clearTimeout(highlightTimer)
  highlightId.value = null
  // The class comes off first, so a second tap on the same quote plays the ring again.
  await nextTick()
  highlightId.value = id
  highlightTimer = setTimeout(() => (highlightId.value = null), HIGHLIGHT_MS)
}

// ------------------------------------------------------------- reactions

// One reaction bar at a time (ChatMessage draws it over its bubble): opened by
// a long press, the bubble's „Reagieren“ button or its pill; closed by a pick,
// a tap anywhere else (the catcher takes that tap, so it opens nothing under
// it), Escape, or her scrolling the thread (a finger or a wheel; the thread
// keeping itself at the newest does not count). Not in a conversation that has gone
// read-only.
const reactingKey = ref<string | null>(null)
const placement = ref<'above' | 'below'>('above')
const canReact = computed(() => view.value === 'ready' && !!store.info && !store.info.departed)

function openReactions(key: string, element: HTMLElement) {
  // Under the bubble when the bar would run under the top bar.
  const chrome = document.querySelector('[data-testid="chat.head"]')?.getBoundingClientRect().bottom ?? 0
  const bar = Number.parseFloat(getComputedStyle(element).getPropertyValue('--size-button-md')) || 40
  placement.value = element.getBoundingClientRect().top - bar * 1.5 < chrome ? 'below' : 'above'
  reactingKey.value = key
}
function closeReactions() {
  reactingKey.value = null
}
async function react(messageId: string, emoji: ReactionEmoji) {
  mediaError.value = null
  if (!(await store.react(messageId, emoji))) mediaError.value = chat.reactions.failed
}
watch(id, closeReactions)
onBeforeUnmount(() => clearTimeout(highlightTimer))
function onReactionKey(event: KeyboardEvent) {
  if (event.key === 'Escape') closeReactions()
}
watch(reactingKey, (key) => {
  if (key) window.addEventListener('keydown', onReactionKey)
  else window.removeEventListener('keydown', onReactionKey)
})
onBeforeUnmount(() => window.removeEventListener('keydown', onReactionKey))

/**
 * The picture the full-screen viewer shows. Only its key is held: `store.items` rebuilds its objects on every
 * change (a new message, a re-signed URL), so the viewer has to look the item up again to follow — holding the
 * object would keep the URL it was opened with.
 */
const viewingKey = ref<string | null>(null)
const viewing = computed(() => store.items.find((i) => i.key === viewingKey.value) ?? null)
const viewingLabel = computed(() =>
  viewing.value?.media?.kind === 'gif' ? chat.media.gif(viewing.value.mine) : chat.media.photo(!!viewing.value?.mine),
)

/**
 * A picture did not load, in the thread or full screen: the signed URL has run out (fifteen minutes; the
 * audit of 2026-10-14 counted 14 chat photos whose URL had expired) and is signed anew. The URL the
 * thread draws changes with it, so the bubble and the open viewer both take the picture from there.
 */
function mediaFailed(path: string | null | undefined) {
  if (path) store.mediaFailed(path)
}

const profileLabel = computed(() =>
  store.info ? chat.openProfile(store.info.isHost ? `${store.info.name}, ${memberCopy.host}` : store.info.name) : '',
)
</script>

<template>
  <div
    class="chat-screen"
    :style="frame"
    :data-keyboard="keyboardUp || undefined"
    data-testid="chat.screen"
    :data-status="view"
  >
    <!-- The thread: the whole screen, scrolling under the glass. -->
    <div
      ref="scroller"
      class="list"
      data-testid="chat.list"
      @scroll.passive="onScroll"
      @touchstart.passive="onThreadTouchStart"
      @touchmove.passive="onThreadTouchMove"
      @wheel.passive="onThreadWheel"
    >
      <div v-if="view === 'loading'" class="loading" role="status" :aria-label="chat.loading" data-testid="chat.loading">
        <!-- The head's placeholder, in the head's own boxes: her face, her name, the mono line.
             The head takes exactly its place, so nothing moves when the chat is there. -->
        <div class="head" data-testid="chat.stageSkeleton">
          <span class="who">
            <UiSkeleton class="size-(--size-cover-md) rounded-pill" />
            <span class="name"><UiSkeleton class="ghost-name" :wave="0.15" /></span>
          </span>
          <span class="ghost-line mt-sm"><UiSkeleton class="ghost-meta" :wave="0.3" /></span>
        </div>
        <UiSkeleton class="bubble-skeleton w-3/5" />
        <UiSkeleton class="bubble-skeleton w-1/2 self-end" :wave="1" />
        <UiSkeleton class="bubble-skeleton w-2/3" :wave="2" />
      </div>

      <div v-else-if="view === 'unavailable'" class="state" data-testid="chat.unavailable">
        <UiEmptyState screen="chat" :title="store.error ?? ''" :text="chat.unavailable.text">
          <UiButton size="md" data-testid="chat.toInbox" @click="router.replace('/friends')">{{ chat.unavailable.back }}</UiButton>
        </UiEmptyState>
      </div>

      <div v-else-if="view === 'error'" class="state error" data-testid="chat.loadError">
        <ErrorBanner>{{ store.error }}</ErrorBanner>
        <UiButton tone="secondary" size="md" data-testid="chat.reload" @click="store.open(id)">
          {{ chat.loadFailed.retry }}
        </UiButton>
      </div>

      <ol
        v-else-if="view === 'ready'"
        ref="threadEl"
        class="thread"
        :aria-label="chat.title(store.info?.name ?? null)"
        data-testid="chat.thread"
      >
        <!-- The head: the conversation begins with her, as a book page begins with its cover. -->
        <li v-if="headShown" ref="head" class="head" data-testid="chat.stage">
          <UiAmbient :colors="null" />
          <!-- She deleted her account (#21): no profile to open, a neutral face. -->
          <span v-if="store.info!.departed" class="who" data-testid="chat.profile" data-departed="true">
            <MemberAvatar :member-id="null" :name="store.info!.name" size="xl" solid />
            <span class="name text-ink-muted" data-testid="chat.name">{{ store.info!.name }}</span>
          </span>
          <button v-else type="button" class="who" :aria-label="profileLabel" data-testid="chat.profile" @click="openProfile">
            <MemberAvatar :member-id="store.info!.memberId" :name="store.info!.name" :photo="store.info!.avatarUrl" size="xl" solid />
            <span class="name">
              <span class="truncate" data-testid="chat.name">{{ store.info!.name }}</span>
              <MemberHostBadge v-if="store.info!.isHost" />
            </span>
          </button>
          <p v-if="store.info!.departed" class="figures relative mt-sm text-meta text-ink-faint">
            {{ chat.departed.readOnly }}
          </p>
          <p v-else-if="headMeta" class="figures relative mt-sm text-meta text-ink-faint" data-testid="chat.stageMeta">
            {{ headMeta }}
          </p>

          <div v-if="bond" class="bond" data-testid="chat.bond">
            <UiCover
              v-if="bond.book"
              :title="bond.book.title"
              :authors="bond.book.author ? [bond.book.author] : []"
              :src="bond.book.cover"
              size="sm"
              decorative
            />
            <p class="flex min-w-0 flex-col gap-xxs text-left">
              <span class="eyebrow">{{ matchingCopy.title }}</span>
              <span class="text-subhead text-ink">
                <template v-for="(part, index) in bond.lead" :key="index">
                  <span v-if="part.title" class="book-title">{{ part.text }}</span>
                  <template v-else>{{ part.text }}</template>
                </template>
              </span>
              <span v-if="bond.more" class="text-caption text-ink-faint">{{ bond.more }}</span>
            </p>
          </div>
        </li>

        <li v-if="store.thread?.hasMore || store.olderStatus !== 'idle'" class="older" data-testid="chat.older">
          <button v-if="store.olderStatus === 'error'" type="button" class="olderRetry" data-testid="chat.olderRetry" @click="older">
            {{ chat.olderFailed }} {{ chat.olderRetry }}
          </button>
          <span v-else class="eyebrow" role="status">{{ chat.olderLoading }}</span>
        </li>

        <template v-for="(row, index) in rows" :key="row.key">
          <li v-if="row.type === 'day'" class="day" data-testid="chat.day">{{ row.label }}</li>
          <li v-else class="msg" :class="{ follows: follows(index), reacting: reactingKey === row.key }">
            <ChatMessage
              :item="itemOf(row)!"
              :quote="itemOf(row)!.quote"
              :highlight="!!itemOf(row)!.id && highlightId === itemOf(row)!.id"
              :read="row.key === store.readKey"
              :fresh="store.fresh.has(row.key)"
              :signed="!follows(index)"
              :ends-run="!follows(index + 1)"
              :can-react="canReact"
              :reacting="reactingKey === row.key"
              :placement="placement"
              @retry="store.retry"
              @open="viewingKey = $event.key"
              @react-open="openReactions"
              @react-close="closeReactions"
              @react="react"
              @reply="startReply"
              @quote-tap="openQuote"
              @media-failed="mediaFailed"
            />
          </li>
        </template>
      </ol>
    </div>

    <!-- While a reaction bar is open, a tap anywhere else only closes it. -->
    <div v-if="reactingKey" class="catcher" aria-hidden="true" data-testid="chat.reactionCatcher" @pointerdown.prevent @click="closeReactions" />

    <!-- Libellus' top bar over the page: back, her name once the head is gone, the ⋯. -->
    <div class="veil" aria-hidden="true" />
    <header class="top bar-top safe-x pointer-events-none" data-testid="chat.head">
      <div class="relative flex h-(--size-touch) items-center justify-between px-inset">
        <UiRoundButton class="pointer-events-auto" icon="back" :label="chat.back" data-testid="chat.back" @click="back" />

        <!-- Her name while the head is out of sight. The test ids are the head's while it is there. -->
        <Transition name="chat-title">
          <span
            v-if="titleShown && store.info!.departed"
            key="departed"
            class="title text-ink-muted"
            :data-testid="headShown ? undefined : 'chat.profile'"
            :data-departed="headShown ? undefined : 'true'"
          >
            <span class="truncate" :data-testid="headShown ? undefined : 'chat.name'">{{ store.info!.name }}</span>
          </span>
          <button
            v-else-if="titleShown"
            key="member"
            type="button"
            class="title pointer-events-auto"
            :aria-label="profileLabel"
            :data-testid="headShown ? undefined : 'chat.profile'"
            @click="openProfile"
          >
            <span class="truncate" :data-testid="headShown ? undefined : 'chat.name'">{{ store.info!.name }}</span>
            <MemberHostBadge v-if="store.info!.isHost" />
          </button>
        </Transition>

        <UiRoundButton
          v-if="store.info?.memberId && !store.info.departed"
          class="pointer-events-auto"
          icon="more"
          :label="safetyCopy.menuButton(store.info.name)"
          aria-haspopup="dialog"
          data-testid="chat.menu"
          @click="openMenu"
        />
        <span v-else class="size-(--size-touch)" aria-hidden="true" />
      </div>
    </header>

    <!-- No connection: one quiet line under the buttons. -->
    <Transition name="chat-offline">
      <p v-if="store.offline" class="offline glass edge" role="status" data-testid="chat.offline">{{ chat.offline }}</p>
    </Transition>

    <!-- Under the composer the thread disappears: the glass blurs what is behind it, this takes the rest
         (the gaps between the chips, the strip down to the keyboard). -->
    <div class="floor" aria-hidden="true" data-testid="chat.floor" />

    <!-- The composer floats where Libellus floats its palette and its tab bar. -->
    <div ref="dock" class="dock float-bottom">
      <div class="mx-auto max-w-(--size-max-content)">
        <p v-if="mediaError && view === 'ready'" class="mediaError" role="alert" data-testid="chat.mediaError">
          {{ mediaError }}
        </p>
        <!-- Read-only once she deleted her account (#21): one quiet line instead of the composer. -->
        <p v-if="view === 'ready' && store.info?.departed" class="readOnly glass edge" role="status" data-testid="chat.readOnly">
          {{ chat.departed.readOnly }}
        </p>
        <ChatComposer
          v-else-if="view === 'ready'"
          ref="composer"
          v-model="draft"
          :gifs="store.gifsConfigured"
          :quote="replyingTo"
          @send="send"
          @share-phone="phoneOpen = true"
          @photo="sendPhoto"
          @gif="openGifs"
          @voice="sendVoice"
          @voice-error="mediaError = $event"
          @cancel-quote="store.cancelReply()"
        />
      </div>
    </div>

    <ChatPhoneSheet v-model:open="phoneOpen" />
    <ChatGifPicker v-model:open="gifOpen" @pick="sendGif" />
    <ChatMediaViewer
      :url="viewing?.media?.url ?? null"
      :label="viewingLabel"
      @close="viewingKey = null"
      @failed="mediaFailed(viewing?.media?.path)"
    />
    <MemberSheetHost />
  </div>
</template>

<style scoped>
.chat-screen {
  /* The composer's height until it is measured: the field and the actions above it. */
  --chat-dock: calc(var(--size-touch) * 2 + var(--spacing-sm));
  position: fixed;
  top: 0;
  right: 0;
  bottom: var(--keyboard-inset, 0px);
  left: 0;
  background: var(--color-surface);
}
/* The keyboard takes the home indicator's room: the capsule sits right on it. */
.chat-screen[data-keyboard] {
  --float-bottom: var(--spacing-sm);
}
/* iOS 26's form accessory bar (‹ › ✓) is outside the visual viewport, i.e. counted as keyboard, and draws a
   snapshot of the page under it that no CSS reaches. The screen ends on the keyboard; under it the page colour
   goes on (the floor's continuation), so the pill shows calm paper and not a bubble or the page behind. */
.chat-screen[data-keyboard]::after {
  position: absolute;
  top: 100%;
  right: 0;
  left: 0;
  height: calc(var(--size-touch) * 3);
  background: var(--color-surface);
  content: '';
  pointer-events: none;
}

/* ------------------------------------------------------------------ thread */

.list {
  position: absolute;
  inset: 0;
  overflow-y: auto;
  /* A bubble pulled right (the swipe to answer, r10) sits past the thread's edge: clipped, never a
     sideways scroll of the thread. */
  overflow-x: clip;
  overscroll-behavior: contain;
  /* A double tap likes a message (ChatMessage), it does not zoom the page on iOS. */
  touch-action: manipulation;
}
/* The room the floating chrome needs belongs to the thread itself, not to the
   scroller: a scroller's own bottom padding is not always scrollable (WebKit). */
.thread,
.loading,
.state {
  padding-top: calc(var(--bar-top) + var(--size-touch));
  padding-bottom: calc(var(--float-bottom) + var(--chat-dock) + var(--spacing-md));
}
.thread {
  display: flex;
  /* A pixel taller than the scroller, so it always scrolls: a drag on a short
     thread is the thread's (and stops there, overscroll-behavior), never a
     pan of the window behind the keyboard. */
  min-height: calc(100% + 1px);
  max-width: var(--size-max-content);
  flex-direction: column;
  justify-content: flex-end;
  margin: 0 auto;
  padding-right: var(--spacing-md);
  padding-left: var(--spacing-md);
  list-style: none;
}
/* Everything under the head is positioned, so the head's light stays behind it
   (as Libellus' book page keeps its content above UiAmbient). */
.msg,
.day,
.older {
  position: relative;
}
.msg {
  padding-top: var(--spacing-sm);
}
/* The message whose reaction bar is open stands over the catcher. */
.msg.reacting {
  z-index: 21;
}
.catcher {
  position: absolute;
  inset: 0;
  z-index: 20;
}
.msg.follows {
  padding-top: var(--spacing-xs);
}
.day {
  padding: var(--spacing-md) 0 var(--spacing-xs);
  text-align: center;
  font-family: var(--font-mono);
  font-size: var(--text-eyebrow);
  line-height: var(--text-eyebrow--line-height);
  letter-spacing: var(--text-eyebrow--letter-spacing);
  font-weight: var(--text-eyebrow--font-weight);
  text-transform: uppercase;
  color: var(--color-ink-faint);
}
.older {
  display: flex;
  justify-content: center;
  padding: var(--spacing-sm) 0;
}
.olderRetry {
  min-height: var(--size-touch);
  font-size: var(--text-caption);
  color: var(--color-accent-ink);
}

/* ------------------------------------------------------ the marks under a message */

/* The bubbles themselves (hers a raised paper card, mine ink) are `ChatMessage`'s own. */
/* The marks under a bubble (time, "Gelesen", "Wird gesendet …") are mono, as every figure is. */
.thread :deep([data-testid='chat.time']),
.thread :deep([data-testid='chat.read']),
.thread :deep([data-testid='chat.sending']) {
  font-family: var(--font-mono);
  font-size: var(--text-meta);
  line-height: var(--text-meta--line-height);
}
.thread :deep([data-testid='chat.system']) {
  font-size: var(--text-caption);
  color: var(--color-ink-faint);
}

/* --------------------------------------------------------------- the head */

/* The head stands at the top of the thread, the messages at its foot: while the
   conversation is shorter than the screen, the room between them is what gives,
   so the head never moves (not when the chat opens, not when a message comes). */
.head {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-bottom: auto;
  padding: var(--spacing-md) var(--spacing-md) var(--spacing-xl);
  text-align: center;
}
/* The placeholder's lines, as tall as the lines they stand for. */
.ghost-name {
  width: 7.5em;
  height: 0.8em;
  border-radius: var(--radius-pill);
}
.name:has(> .ghost-name) {
  height: var(--text-title--line-height);
}
.ghost-line {
  display: flex;
  height: var(--text-meta--line-height);
  align-items: center;
  font-size: var(--text-meta);
}
.ghost-meta {
  width: 18em;
  height: 0.9em;
  border-radius: var(--radius-pill);
}
/* The light falls past the head into the first messages and never shortens
   the thread: it is out of the flow (and the theme's: none in Papier and Blau). */
.head :deep(.ambient) {
  top: calc(-1 * var(--spacing-xl));
  left: calc(-1 * var(--spacing-md));
  right: calc(-1 * var(--spacing-md));
}
.who {
  position: relative;
  display: flex;
  max-width: 100%;
  flex-direction: column;
  align-items: center;
  gap: var(--spacing-md);
  border-radius: var(--radius-lg);
}
.who:focus-visible {
  outline: var(--stroke-focus) solid var(--color-accent);
  outline-offset: 4px;
}
.who :deep([data-avatar-photo]),
.who > span:first-child {
  box-shadow: var(--shadow-cover);
}
.name {
  display: flex;
  max-width: 100%;
  align-items: center;
  gap: var(--spacing-xs);
  font-size: var(--text-title);
  line-height: var(--text-title--line-height);
  letter-spacing: var(--text-title--letter-spacing);
  font-weight: var(--text-title--font-weight);
}
.bond {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: var(--spacing-ms);
  margin-top: var(--spacing-lg);
  padding: var(--spacing-ms) var(--spacing-inset);
  border-radius: var(--radius-lg);
  background: var(--color-surface-raised);
  box-shadow: var(--shadow-raised);
}

/* ------------------------------------------------------- floating chrome */

/* Solid room colour behind the status bar, fading out under the buttons. */
.veil {
  position: absolute;
  top: 0;
  right: 0;
  left: 0;
  z-index: 20;
  /* The bar's row, then `md` of fade. Opaque all the way down to the buttons' lower edge: the thread
     is gone behind the status bar and the round buttons (a bubble showing through the row beside
     the title read as clutter; test round r8), and fades out only below them. */
  height: calc(var(--bar-top) + var(--size-touch) + var(--spacing-md));
  background: linear-gradient(
    to bottom,
    var(--color-surface) calc(var(--bar-top) + var(--size-touch)),
    transparent
  );
  pointer-events: none;
}
.top {
  position: absolute;
  top: 0;
  right: 0;
  left: 0;
  z-index: 30;
  /* Chrome that does not scroll takes no pan (a drag on it would pan the window with the keyboard up). */
  touch-action: none;
  margin: 0 auto;
  max-width: var(--size-max-content);
}
.title {
  position: absolute;
  left: 50%;
  display: flex;
  max-width: 58%;
  align-items: center;
  gap: var(--spacing-xs);
  translate: -50% 0;
  font-size: var(--text-body);
  font-weight: var(--font-weight-medium);
  color: var(--color-ink);
}
.title:focus-visible {
  outline: var(--stroke-focus) solid var(--color-accent);
  outline-offset: 4px;
  border-radius: var(--radius-sm);
}

.chat-title-enter-active {
  transition:
    opacity var(--duration-standard) var(--ease-standard),
    translate var(--duration-standard) var(--ease-standard);
}
.chat-title-leave-active {
  transition:
    opacity var(--duration-exit) var(--ease-exit),
    translate var(--duration-exit) var(--ease-exit);
}
.chat-title-enter-from,
.chat-title-leave-to {
  opacity: 0;
  translate: -50% calc(-1 * var(--spacing-xs));
}

.offline {
  position: absolute;
  top: calc(var(--bar-top) + var(--size-touch) + var(--spacing-xs));
  right: 0;
  left: 0;
  z-index: 25;
  margin: 0 auto;
  width: fit-content;
  max-width: 84%;
  padding: var(--spacing-xs) var(--spacing-md);
  border-radius: var(--radius-pill);
  text-align: center;
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  color: var(--color-ink-muted);
  box-shadow: var(--shadow-float);
}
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

/* ---------------------------------------------------------------- composer */

/* The thread ends at the composer: from just above the dock (its height is measured, `--chat-dock`)
   down to the keyboard the page is opaque, with `md` of fade above it, so no bubble shows between
   the chips or under the capsule's rim. */
.floor {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 25;
  height: calc(var(--float-bottom) + var(--chat-dock) + var(--spacing-md));
  background: linear-gradient(to top, var(--color-surface) calc(100% - var(--spacing-md)), transparent);
  pointer-events: none;
}

.dock {
  position: absolute;
  right: calc(var(--safe-area-right) + var(--spacing-ms));
  left: calc(var(--safe-area-left) + var(--spacing-ms));
  z-index: 30;
  /* As the top bar. The field still scrolls its own text past five lines (a
     scroller inside takes its pan; measured in the iOS Simulator). */
  touch-action: none;
}
.mediaError {
  margin: 0 0 var(--spacing-sm);
  text-align: center;
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  color: var(--color-error);
}
.readOnly {
  margin: 0;
  padding: var(--spacing-ms) var(--spacing-md);
  border-radius: var(--radius-xl);
  text-align: center;
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  color: var(--color-ink-muted);
  box-shadow: var(--shadow-palette);
}

/* ------------------------------------------------------- loading and error */

.loading {
  display: flex;
  min-height: 100%;
  max-width: var(--size-max-content);
  flex-direction: column;
  justify-content: flex-end;
  gap: var(--spacing-sm);
  margin: 0 auto;
  padding-right: var(--spacing-md);
  padding-left: var(--spacing-md);
}
.bubble-skeleton {
  height: var(--spacing-xxl);
  border-radius: var(--radius-lg);
}
.state {
  max-width: var(--size-max-content);
  margin: 0 auto;
}
.state.error {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--spacing-md);
  padding-right: var(--spacing-md);
  padding-left: var(--spacing-md);
}
</style>
