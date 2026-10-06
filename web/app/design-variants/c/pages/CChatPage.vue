<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { chat } from '~/copy/chat'
import { genreNames } from '~/copy/genres'
import { member as memberCopy } from '~/copy/member'
import { timeline, type TimelineRow } from '~/components/chat/timeline'
import type { GifItem } from '~/data/chat'
import { createMembers, type MemberProfile } from '~/data/members'
import type { Book } from '~/data/profile'
import { useChatStore, type ChatItem } from '~/stores/chat'
import { useProfileStore } from '~/stores/profile'
import CAmbient from '../ui/CAmbient.vue'
import CAvatar from '../ui/CAvatar.vue'
import CButton from '../ui/CButton.vue'
import CCover from '../ui/CCover.vue'
import CEmptyState from '../ui/CEmptyState.vue'
import CRoundButton from '../ui/CRoundButton.vue'
import CChatComposer from '../chat/CChatComposer.vue'
import { reasonsBetween, summary, type Side } from '../../b/kit/reasons'

// The chat in layout C: Libellus' chrome over one long page. Libellus knows no chat, so the
// screen is built out of what it has — a pushed screen's chrome (`components/ui/TopBar.vue`),
// a book page's head and the search palette's query row:
//
// * The thread fills the screen and scrolls under round glass buttons: back on the left, the ⋯
//   on the right, with a thin veil behind them so a status bar stays legible. Once the head is
//   scrolled away her name takes the middle of the bar, as Libellus' top bar shows a title; it
//   opens her profile, as the old head's face did (`?mitglied=`).
// * The beginning of the conversation is a book page's head: her face large in its ring, her
//   name, one mono line ("Freiburg im Breisgau · seit 27. Sep."), the light of the book you
//   share (CAmbient) and "Was euch verbindet" with that book's cover.
// * The composer is the palette's query row: a glass capsule floating at the bottom
//   (CChatComposer), with Foto, GIF and Nummer teilen as quiet round controls on its lead.
// * Bubbles: Libellus has none. Hers are the quiet fill, mine ink with on-ink type, both in
//   Libellus' radius — `ChatMessage` keeps all its logic and wears that through the thread's
//   scoped CSS below, so retries, pictures, the phone card and the read mark stay as they are.
//
// Everything it shows and does is still `pages/inbox/[id].vue`'s (as `b/pages/BChatPage.vue`
// forked it): the store, the realtime catch-up, the keyboard's visual viewport (`frame` /
// `data-keyboard`), paging up, read marks, pictures, the GIF picker, the phone sheet, a
// departed member's read-only line.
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

function back() {
  void navigateTo('/inbox')
}

// ------------------------------------------------------------------- head

/** The head stands above the first message, once the beginning of the conversation is there. */
const headShown = computed(() => store.status === 'ready' && !!store.info && !store.thread?.hasMore)

const since = computed(() => {
  if (store.thread?.hasMore) return null
  const first = store.items[0]
  if (!first) return null
  const at = new Date(first.createdAt)
  const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('de-DE', options).format(at)
  const day = part({ day: 'numeric', month: 'short' })
  return at.getFullYear() === now.value.getFullYear() ? day : `${day} ${at.getFullYear()}`
})

// Her profile, for her town and for what the two share. The host's conversation keeps a quieter
// head (she is there for the weekend, not for a match), so it asks for nothing more.
const her = ref<MemberProfile | null>(null)
watch(
  () => [store.info?.memberId, store.info?.departed] as const,
  async ([memberId, departed]) => {
    her.value = null
    if (!memberId || departed) return
    const client = useBackend()
    if (!client) return
    const result = await createMembers(client).getMemberProfile(memberId)
    if (result.error === null && store.info?.memberId === memberId) her.value = result.data
  },
  { immediate: true },
)

/** The mono line under her name: where she lives, and since when you are connected. */
const headMeta = computed(() => {
  const parts = [her.value?.city ?? null]
  if (!store.info?.isHost && since.value) parts.push(`seit ${since.value}`)
  return parts.filter(Boolean).join(' · ')
})

const profile = useProfileStore()

/** My side of a reason, as CFriendsPage and CProfileBody build it. */
const me = computed<Side | null>(() => {
  const mine = profile.profile
  if (!mine?.isComplete) return null
  return {
    weekends: mine.weekends.map((weekend) => weekend.title),
    genres: genreNames(mine.genres, mine.genreOther),
    top: mine.topBooks,
    hate: mine.hateBooks,
    sub: mine.more.subBooks,
    more: mine.more,
    city: mine.city,
  }
})

/** "Was euch verbindet": the strongest reason, with the cover of the book it is about. */
const bond = computed(() => {
  const mine = me.value
  const hers = her.value
  if (!mine || !hers || store.info?.isHost) return null
  return summary(
    reasonsBetween(mine, {
      weekends: hers.weekendTitles,
      genres: genreNames(hers.genres, hers.genreOther),
      top: hers.topBooks,
      hate: hers.hateBooks,
      sub: hers.more.subBooks,
      more: hers.more,
      city: hers.city,
    }).slice(0, 3),
  )
})

/** The title inside a reason is set in the serif: the sentence split before the book. */
function splitBook(text: string, book: Book | null): { lead: string; book: string | null; tail: string } {
  if (!book) return { lead: text, book: null, tail: '' }
  const at = text.indexOf(book.title)
  if (at < 0) return { lead: text, book: null, tail: '' }
  return { lead: text.slice(0, at), book: book.title, tail: text.slice(at + book.title.length) }
}
const bondLead = computed(() => (bond.value ? splitBook(bond.value.lead, bond.value.book) : null))

/** The light of the page: the book you share, else her name's cloth. */
const light = computed(() => bond.value?.book?.title ?? store.info?.name ?? null)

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

/** The head is out of sight: her name takes the middle of the top bar. */
const head = ref<HTMLElement | null>(null)
const headOnScreen = ref(false)
let headWatcher: IntersectionObserver | null = null
watch(head, (el) => {
  headWatcher?.disconnect()
  headWatcher = null
  headOnScreen.value = false
  if (!el || typeof IntersectionObserver === 'undefined') return
  headWatcher = new IntersectionObserver(
    (entries) => (headOnScreen.value = entries[0]?.isIntersecting ?? false),
    { root: scroller.value, rootMargin: '-72px 0px 0px 0px' },
  )
  headWatcher.observe(el)
})
onBeforeUnmount(() => headWatcher?.disconnect())

const titleShown = computed(() => store.status === 'ready' && !!store.info && !headOnScreen.value)

// The head grows a little later than the rest (her town and what connects you are fetched): as
// long as she is at the newest message, the thread stays there while that happens — what grew is
// taken off the distance to the bottom, so a late card never pushes the newest away.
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

// The floating composer is as tall as it is (the lead comes and goes): the thread keeps that
// much room below its last message, so nothing ever hides under the glass.
const dock = ref<HTMLElement | null>(null)
const dockHeight = ref(62)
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
    class="c-chat"
    :style="{ ...frame, '--c-dock': `${dockHeight}px` }"
    :data-keyboard="viewport.keyboard || undefined"
    data-testid="chat.screen"
    :data-status="store.status"
  >
    <!-- The thread: the whole screen, scrolling under the glass. -->
    <div ref="scroller" class="list" data-testid="chat.list" @scroll.passive="onScroll">
      <div v-if="store.status === 'loading'" class="loading" role="status" :aria-label="chat.loading" data-testid="chat.loading">
        <span class="bar in" />
        <span class="bar out" />
        <span class="bar in short" />
      </div>

      <div v-else-if="store.status === 'unavailable'" class="state" data-testid="chat.unavailable">
        <CEmptyState screen="chat" :title="store.error ?? ''" :text="chat.unavailable.text">
          <CButton size="md" data-testid="chat.toInbox" @click="router.replace('/inbox')">{{ chat.unavailable.back }}</CButton>
        </CEmptyState>
      </div>

      <div v-else-if="store.status === 'error'" class="state error" data-testid="chat.loadError">
        <ErrorBanner>{{ store.error }}</ErrorBanner>
        <CButton tone="secondary" size="md" data-testid="chat.reload" @click="store.open(id)">
          {{ chat.loadFailed.retry }}
        </CButton>
      </div>

      <ol
        v-else-if="store.status === 'ready'"
        ref="threadEl"
        class="thread"
        :aria-label="chat.title(store.info?.name ?? null)"
        data-testid="chat.thread"
      >
        <!-- The head: the conversation begins with her, as a book page begins with its cover. -->
        <li v-if="headShown" ref="head" class="head" data-testid="chat.stage">
          <CAmbient :title="light" />
          <CAvatar
            :member-id="store.info!.departed ? null : store.info!.memberId"
            :name="store.info!.name"
            :photo="store.info!.avatarUrl ?? undefined"
            size="xl"
            class="relative shadow-cover"
          />
          <h2 class="relative mt-md max-w-full truncate text-title" data-testid="chat.stageName">
            {{ store.info!.name }}
            <MemberHostBadge v-if="store.info!.isHost" />
          </h2>
          <p v-if="store.info!.departed" class="figures relative mt-sm text-meta text-ink-faint">
            {{ chat.departed.readOnly }}
          </p>
          <p v-else-if="headMeta" class="figures relative mt-sm text-meta text-ink-faint" data-testid="chat.stageMeta">
            {{ headMeta }}
          </p>

          <div v-if="bond && bondLead" class="bond" data-testid="chat.bond">
            <CCover v-if="bond.book" :title="bond.book.title" :author="bond.book.author" size="sm" decorative />
            <p class="flex min-w-0 flex-col gap-xxs text-left">
              <span class="eyebrow">Was euch verbindet</span>
              <span class="text-subhead text-ink">
                {{ bondLead.lead }}<span v-if="bondLead.book" class="book-title">{{ bondLead.book }}</span>{{ bondLead.tail }}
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
          <li v-else :class="follows(index) ? 'msg follows' : 'msg'">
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

    <!-- Libellus' top bar over the page: back, her name once the head is gone, the ⋯ menu. -->
    <div class="veil" aria-hidden="true" />
    <header class="bar-top safe-x top pointer-events-none" data-testid="chat.head">
      <div class="relative flex h-(--size-touch) items-center justify-between px-inset">
        <CRoundButton class="pointer-events-auto" icon="back" :label="chat.back" data-testid="chat.back" @click="back" />

        <!-- A member who deleted her account (#21) has no profile to open: her name stands quiet. -->
        <Transition name="c-title">
          <span
            v-if="titleShown && store.info!.departed"
            key="departed"
            class="title text-ink-muted"
            data-testid="chat.profile"
            data-departed="true"
          >
            <span class="truncate" data-testid="chat.name">{{ store.info!.name }}</span>
          </span>
          <button
            v-else-if="titleShown"
            key="member"
            type="button"
            class="title pointer-events-auto"
            :aria-label="chat.openProfile(store.info!.isHost ? `${store.info!.name}, ${memberCopy.host}` : store.info!.name)"
            data-testid="chat.profile"
            @click="openProfile"
          >
            <span class="truncate" data-testid="chat.name">{{ store.info!.name }}</span>
            <MemberHostBadge v-if="store.info!.isHost" />
          </button>
        </Transition>

        <span v-if="store.info?.memberId && !store.info.departed" class="menu pointer-events-auto">
          <SafetyMenuButton :member-id="store.info.memberId" :name="store.info.name" :conversation-id="id" data-testid="chat.menu" />
        </span>
        <span v-else class="size-(--size-touch)" aria-hidden="true" />
      </div>
    </header>

    <!-- No connection: one quiet line under the buttons. -->
    <Transition name="c-offline">
      <p v-if="store.offline" class="offline glass edge" role="status" data-testid="chat.offline">{{ chat.offline }}</p>
    </Transition>

    <!-- The composer floats where Libellus floats its palette and its tab bar. -->
    <div ref="dock" class="float-bottom dock">
      <div class="mx-auto max-w-(--size-max-content)">
        <p v-if="mediaError && store.status === 'ready'" class="mediaError" role="alert" data-testid="chat.mediaError">
          {{ mediaError }}
        </p>
        <!-- Read-only once she deleted her account (#21): one quiet line instead of the composer. -->
        <p
          v-if="store.status === 'ready' && store.info?.departed"
          class="readOnly glass edge"
          role="status"
          data-testid="chat.readOnly"
        >
          {{ chat.departed.readOnly }}
        </p>
        <CChatComposer
          v-else-if="store.status === 'ready'"
          v-model="draft"
          @send="send"
          @share-phone="phoneOpen = true"
          @photo="sendPhoto"
          @gif="openGifs"
        />
      </div>
    </div>

    <ChatPhoneSheet v-model:open="phoneOpen" />
    <ChatGifPicker v-model:open="gifOpen" @pick="sendGif" />
    <ChatMediaViewer :url="viewing?.media?.url ?? null" :label="viewingLabel" @close="viewing = null" />
    <MemberSheetHost />
  </div>
</template>

<style scoped>
.c-chat {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: 100dvh;
  background: var(--color-surface);
  font-family: var(--font-sans);
}
/* The keyboard takes the home indicator's room: the capsule sits right on it. */
.c-chat[data-keyboard] {
  --float-bottom: var(--spacing-sm);
}

/* ------------------------------------------------------------------ thread */

.list {
  position: absolute;
  inset: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}
/* The room the floating chrome needs belongs to the thread itself, not to the scroller: a
   scroller's own bottom padding is not always scrollable (WebKit). */
.thread,
.loading,
.state {
  padding-top: calc(var(--bar-top) + var(--size-touch));
  padding-bottom: calc(var(--float-bottom) + var(--c-dock, 62px) + var(--spacing-md));
}
.thread {
  display: flex;
  min-height: 100%;
  max-width: var(--size-max-content);
  flex-direction: column;
  justify-content: flex-end;
  margin: 0 auto;
  padding-right: var(--spacing-md);
  padding-left: var(--spacing-md);
  list-style: none;
}
/* Everything under the head is positioned, so the head's light stays behind it (as Libellus'
   book page keeps its content above UiAmbient). */
.msg,
.day,
.older {
  position: relative;
}
.msg {
  padding-top: var(--spacing-sm);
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
  border: 0;
  background: none;
  font-size: var(--text-caption);
  color: var(--color-accent-ink);
}

/* ------------------------------------------- bubbles, in Libellus' manner */

/* Libellus has no chat: `ChatMessage` keeps every bit of its logic and only puts on Libellus'
   skin here — hers the quiet fill, mine ink with on-ink type, both at the soft radius with a
   short tail corner on the speaker's side; a picture in the same frame. */
.thread :deep([data-testid='chat.bubble']) {
  border-radius: var(--radius-lg);
  padding: var(--spacing-sm) var(--spacing-inset);
  font-family: var(--font-sans);
  font-size: var(--text-body);
  line-height: var(--text-body--line-height);
  letter-spacing: var(--text-body--letter-spacing);
}
.thread :deep([data-mine='true'] [data-testid='chat.bubble']) {
  border-bottom-right-radius: var(--spacing-sm);
  background: var(--color-ink);
  color: var(--color-on-ink);
}
.thread :deep([data-testid='chat.message']:not([data-mine]) [data-testid='chat.bubble']) {
  border-bottom-left-radius: var(--spacing-sm);
  background: var(--color-fill-strong);
  color: var(--color-ink);
}
.thread :deep([data-testid='chat.media']),
.thread :deep([data-testid='chat.mediaRemoved']) {
  border-radius: var(--radius-md);
  background: var(--color-fill);
}
.thread :deep([data-mine='true'] [data-testid='chat.media']) {
  border-bottom-right-radius: var(--spacing-sm);
}
.thread :deep([data-testid='chat.message']:not([data-mine]) [data-testid='chat.media']) {
  border-bottom-left-radius: var(--spacing-sm);
}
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

.head {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: var(--spacing-md) var(--spacing-md) var(--spacing-xl);
  text-align: center;
}
/* The light the shared book throws falls past the head into the first messages, and never
   shortens the thread: it is out of the flow. It comes up out of the paper rather than starting
   on an edge, so a thread that does not fill the screen has no seam above its head. */
.head :deep(.ambient) {
  top: calc(-1 * var(--spacing-xl));
  left: calc(-1 * var(--spacing-md));
  right: calc(-1 * var(--spacing-md));
  -webkit-mask-image: linear-gradient(to bottom, transparent, #000 24%);
  mask-image: linear-gradient(to bottom, transparent, #000 24%);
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

.veil {
  position: absolute;
  top: 0;
  right: 0;
  left: 0;
  z-index: 20;
  height: calc(var(--bar-top) + var(--size-touch) + var(--spacing-md));
  background: linear-gradient(
    to bottom,
    var(--color-surface) calc(var(--bar-top) + var(--spacing-xs)),
    color-mix(in srgb, var(--color-surface) 80%, transparent) calc(var(--bar-top) + var(--spacing-xl)),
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
  border: 0;
  background: none;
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
/* The ⋯ wears the round glass of Libellus' top bar (the button itself is the app's own). */
.menu {
  display: flex;
}
.menu :deep(button) {
  width: var(--size-touch);
  height: var(--size-touch);
  color: var(--color-ink);
}
.menu :deep(svg) {
  width: var(--size-button-md);
  height: var(--size-button-md);
  padding: 10px;
  border-radius: var(--radius-pill);
  background-color: var(--color-glass);
  -webkit-backdrop-filter: blur(var(--blur-chrome));
  backdrop-filter: blur(var(--blur-chrome));
  box-shadow: inset 0 0 0 var(--stroke-hairline) var(--color-hairline-strong);
}

.c-title-enter-active {
  transition:
    opacity var(--duration-standard) var(--ease-standard),
    translate var(--duration-standard) var(--ease-standard);
}
.c-title-leave-active {
  transition:
    opacity var(--duration-exit) var(--ease-exit),
    translate var(--duration-exit) var(--ease-exit);
}
.c-title-enter-from,
.c-title-leave-to {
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
.c-offline-enter-active {
  transition: opacity var(--duration-standard) var(--ease-standard);
}
.c-offline-leave-active {
  transition: opacity var(--duration-exit) var(--ease-exit);
}
.c-offline-enter-from,
.c-offline-leave-to {
  opacity: 0;
}

/* ---------------------------------------------------------------- composer */

.dock {
  position: absolute;
  right: calc(var(--safe-area-right) + var(--spacing-ms));
  left: calc(var(--safe-area-left) + var(--spacing-ms));
  z-index: 30;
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
.bar {
  height: var(--spacing-xxl);
  border-radius: var(--radius-lg);
  background: var(--color-fill);
}
.bar.out {
  width: 50%;
  align-self: flex-end;
  background: var(--color-fill-strong);
}
.bar.in {
  width: 60%;
}
.bar.short {
  width: 66%;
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
