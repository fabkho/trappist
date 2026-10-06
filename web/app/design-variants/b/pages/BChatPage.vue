<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { chat } from '~/copy/chat'
import { genreNames } from '~/copy/genres'
import { member as memberCopy } from '~/copy/member'
import { timeline, type TimelineRow } from '~/components/chat/timeline'
import type { GifItem } from '~/data/chat'
import { initialsAvatar } from '~/data/initialsAvatar'
import { createMembers, type MemberProfile } from '~/data/members'
import { useChatStore, type ChatItem } from '~/stores/chat'
import { useProfileStore } from '~/stores/profile'
import BCover from '../kit/BCover.vue'
import { reasonsBetween, type Side } from '../kit/reasons'
import BChatComposer from '../chat/BChatComposer.vue'

// The chat in design language B, variant "Bühne" (docs/design-variants/layout-sketches/
// b-4-chat.png, the owner's pick): no head bar and no hairline any more. The thread fills the
// screen and scrolls under floating glass — the round back button top left, the ⋯ top right,
// and, once the stage is gone, a small glass pill with her face and first name between them,
// which opens her profile as the old head did. A thin veil keeps them legible.
//
// The thread begins with her: the stage (shown once the beginning of the conversation is
// loaded) is her face, her name in Lora, where she lives and since when you are connected, and
// one thing that connects you, in the shimmer of her avatar colour. The composer floats where
// the tab bar floats, with "Foto", "GIF" and "Nummer teilen" as glass chips above it.
//
// Everything it shows and does is still `pages/inbox/[id].vue`'s: the store, the realtime
// catch-up, the keyboard's visual viewport (`frame` / `data-keyboard`), paging up, read marks,
// pictures, the GIF picker, the phone sheet, a departed member's read-only line.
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

// ----------------------------------------------------------- floating chrome

function openProfile() {
  const memberId = store.info?.memberId
  if (memberId) void router.replace({ query: { ...route.query, mitglied: memberId } })
}

/** Her first name, which is what the pill has room for. */
const firstName = computed(() => (store.info?.name ?? '').split(' ')[0] ?? '')

/** Her avatar tint: the stage's glow is that colour. */
const tint = computed(() => {
  const info = store.info
  if (!info?.memberId) return 'var(--color-surface-high)'
  return `var(--color-${initialsAvatar(info.memberId, info.name).fill})`
})

// ------------------------------------------------------------------- stage

const MONTHS = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
]

/** The stage stands above the first message, once the beginning of the conversation is there. */
const stageShown = computed(() => store.status === 'ready' && !!store.info && !store.thread?.hasMore)

/**
 * Since when the two are connected: the day of the first message of the conversation (the
 * "Ihr seid jetzt verbunden." line), and only while the whole thread is loaded.
 */
const connectedSince = computed(() => {
  if (store.thread?.hasMore) return null
  const first = store.items[0]
  if (!first) return null
  const at = new Date(first.createdAt)
  const date = `${at.getDate()}. ${MONTHS[at.getMonth()]}`
  return at.getFullYear() === now.value.getFullYear() ? date : `${date} ${at.getFullYear()}`
})

// Her profile, for her city and for what the two share. The host's conversation keeps a
// quieter stage (she is there for the weekend, not for a match), so it asks for nothing more.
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

const stageMeta = computed(() => {
  const parts = [her.value?.city ?? null]
  if (!store.info?.isHost && connectedSince.value) parts.push(`verbunden seit ${connectedSince.value}`)
  return parts.filter(Boolean).join(' · ')
})

const profile = useProfileStore()

/** "Was euch verbindet": one reason, with the cover of the book it is about. */
const bond = computed(() => {
  const mine = profile.profile
  const hers = her.value
  if (!mine?.isComplete || !hers || store.info?.isHost) return null
  const me: Side = {
    weekends: mine.weekends.map((weekend) => weekend.title),
    genres: genreNames(mine.genres, mine.genreOther),
    top: mine.topBooks,
    hate: mine.hateBooks,
    sub: mine.more.subBooks,
    more: mine.more,
    city: mine.city,
  }
  const side: Side = {
    weekends: hers.weekendTitles,
    genres: genreNames(hers.genres, hers.genreOther),
    top: hers.topBooks,
    hate: hers.hateBooks,
    sub: hers.more.subBooks,
    more: hers.more,
    city: hers.city,
  }
  const reasons = reasonsBetween(me, side)
  const first = reasons[0]
  if (!first) return null
  const title = first.book?.title ?? null
  const lead = title && first.text.endsWith(title) ? first.text.slice(0, -title.length).trim() : first.text
  return { lead, title, book: reasons.find((reason) => reason.book)?.book ?? null }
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

/** The stage is out of sight: the pill with her face takes its place up top. */
const stage = ref<HTMLElement | null>(null)
const stageOnScreen = ref(false)
let stageWatcher: IntersectionObserver | null = null
watch(stage, (el) => {
  stageWatcher?.disconnect()
  stageWatcher = null
  stageOnScreen.value = false
  if (!el || typeof IntersectionObserver === 'undefined') return
  stageWatcher = new IntersectionObserver(
    (entries) => (stageOnScreen.value = entries[0]?.isIntersecting ?? false),
    { root: scroller.value, rootMargin: '-72px 0px 0px 0px' },
  )
  stageWatcher.observe(el)
})
onBeforeUnmount(() => stageWatcher?.disconnect())

const pillShown = computed(() => store.status === 'ready' && !!store.info && !stageOnScreen.value)

// The stage grows a little later than the rest (her city and what connects you are fetched):
// as long as she is at the newest message, the thread stays there while that happens — what
// grew is taken off the distance to the bottom, so a late card never pushes the newest away.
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

// The floating composer is as tall as it is (the chips come and go): the thread keeps that
// much room below its last message, so nothing ever hides under the glass.
const dock = ref<HTMLElement | null>(null)
const dockHeight = ref(76)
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
    class="b-chat"
    data-layout-b="chat"
    :style="{ ...frame, '--b-dock': `${dockHeight}px` }"
    :data-keyboard="viewport.keyboard || undefined"
    data-testid="chat.screen"
    :data-status="store.status"
  >
    <!-- The thread: the whole screen, scrolling under the glass. -->
    <div ref="scroller" class="b-chat__list" data-testid="chat.list" @scroll.passive="onScroll">
      <div v-if="store.status === 'loading'" class="b-chat__loading" role="status" :aria-label="chat.loading" data-testid="chat.loading">
        <span class="b-chat__bar b-chat__bar--in" />
        <span class="b-chat__bar b-chat__bar--out" />
        <span class="b-chat__bar b-chat__bar--in b-chat__bar--short" />
      </div>

      <div v-else-if="store.status === 'unavailable'" class="b-chat__state" data-testid="chat.unavailable">
        <ShellEmptyState icon="inbox" :title="store.error ?? ''" :text="chat.unavailable.text">
          <AppButton :block="false" data-testid="chat.toInbox" @click="router.replace('/inbox')">{{ chat.unavailable.back }}</AppButton>
        </ShellEmptyState>
      </div>

      <div v-else-if="store.status === 'error'" class="b-chat__state b-chat__state--error" data-testid="chat.loadError">
        <ErrorBanner>{{ store.error }}</ErrorBanner>
        <AppButton tone="secondary" data-testid="chat.reload" @click="store.open(id)">{{ chat.loadFailed.retry }}</AppButton>
      </div>

      <ol
        v-else-if="store.status === 'ready'"
        ref="threadEl"
        class="b-chat__thread"
        :aria-label="chat.title(store.info?.name ?? null)"
        data-testid="chat.thread"
      >
        <!-- The stage: the conversation begins with her. -->
        <li v-if="stageShown" ref="stage" class="b-chat__stage" :style="{ '--b-tint': tint }" data-testid="chat.stage">
          <span class="b-chat__glow" aria-hidden="true" />
          <AppAvatar
            :member-id="store.info!.departed ? null : store.info!.memberId"
            :name="store.info!.name"
            :photo="store.info!.avatarUrl ?? undefined"
            size="xl"
          />
          <h2 class="b-chat__stage-name" data-testid="chat.stageName">
            {{ store.info!.name }}
            <MemberHostBadge v-if="store.info!.isHost" />
          </h2>
          <p v-if="store.info!.departed" class="b-chat__stage-meta">{{ chat.departed.readOnly }}</p>
          <p v-else-if="stageMeta" class="b-chat__stage-meta">{{ stageMeta }}</p>
          <div v-if="bond" class="b-chat__bond" data-testid="chat.bond">
            <BCover v-if="bond.book" :title="bond.book.title" :author="bond.book.author" size="sm" />
            <span class="b-chat__bond-text">
              <span class="b-chat__bond-label">Was euch verbindet</span>
              <span class="b-chat__bond-lead">{{ bond.lead }}</span>
              <span v-if="bond.title" class="b-chat__bond-title">{{ bond.title }}</span>
            </span>
          </div>
        </li>

        <li v-if="store.thread?.hasMore || store.olderStatus !== 'idle'" class="b-chat__older" data-testid="chat.older">
          <button v-if="store.olderStatus === 'error'" type="button" class="b-chat__olderRetry" data-testid="chat.olderRetry" @click="older">
            {{ chat.olderFailed }} {{ chat.olderRetry }}
          </button>
          <span v-else class="b-chat__olderLoading" role="status">{{ chat.olderLoading }}</span>
        </li>

        <template v-for="(row, index) in rows" :key="row.key">
          <li v-if="row.type === 'day'" class="b-chat__day" data-testid="chat.day">{{ row.label }}</li>
          <li v-else :class="follows(index) ? 'b-chat__msg b-chat__msg--follows' : 'b-chat__msg'">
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

    <!-- The glass over the page: back, her face once the stage is gone, the ⋯ menu. -->
    <div class="b-chat__veil" aria-hidden="true" />
    <div class="b-chat__top" data-testid="chat.head">
      <NuxtLink to="/inbox" :aria-label="chat.back" class="b-chat__round" data-testid="chat.back">
        <span class="b-chat__glass"><ShellIcon name="chevronLeft" size="sm" /></span>
      </NuxtLink>

      <!-- A member who deleted her account (#21) has no profile to open: a neutral face. -->
      <span class="b-chat__center">
        <Transition name="b-pill">
          <span
            v-if="pillShown && store.info!.departed"
            key="departed"
            class="b-chat__pill"
            data-testid="chat.profile"
            data-departed="true"
          >
            <AppAvatar :member-id="null" :name="store.info!.name" size="sm" />
            <span class="b-chat__pill-name b-chat__pill-name--departed" data-testid="chat.name">{{ store.info!.name }}</span>
          </span>
          <button
            v-else-if="pillShown"
            key="member"
            type="button"
            class="b-chat__pill"
            :aria-label="chat.openProfile(store.info!.isHost ? `${store.info!.name}, ${memberCopy.host}` : store.info!.name)"
            data-testid="chat.profile"
            @click="openProfile"
          >
            <AppAvatar :member-id="store.info!.memberId" :name="store.info!.name" :photo="store.info!.avatarUrl ?? undefined" size="sm" />
            <span class="b-chat__pill-name" data-testid="chat.name">{{ firstName }}</span>
            <MemberHostBadge v-if="store.info!.isHost" />
          </button>
        </Transition>
      </span>

      <!-- The ⋯ menu (block, report); not in a conversation whose member left. -->
      <span v-if="store.info?.memberId && !store.info.departed" class="b-chat__round b-chat__round--menu">
        <SafetyMenuButton :member-id="store.info.memberId" :name="store.info.name" :conversation-id="id" data-testid="chat.menu" />
      </span>
      <span v-else class="b-chat__round" aria-hidden="true" />
    </div>

    <!-- No connection: one quiet line under the buttons. -->
    <Transition name="b-chat-offline">
      <p v-if="store.offline" class="b-chat__offline" role="status" data-testid="chat.offline">{{ chat.offline }}</p>
    </Transition>

    <!-- The composer floats where the tab bar floats. -->
    <div ref="dock" class="b-chat__dock">
      <div class="b-chat__dock-inner">
        <p v-if="mediaError && store.status === 'ready'" class="b-chat__mediaError" role="alert" data-testid="chat.mediaError">
          {{ mediaError }}
        </p>
        <!-- Read-only once she deleted her account (#21): one quiet line instead of the composer. -->
        <p
          v-if="store.status === 'ready' && store.info?.departed"
          class="b-chat__readOnly"
          role="status"
          data-testid="chat.readOnly"
        >
          {{ chat.departed.readOnly }}
        </p>
        <BChatComposer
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
.b-chat {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: 100dvh;
  background: var(--color-surface);
  /* Where the floating composer sits — and how much room the thread leaves it. */
  --b-dock-gap: calc(env(safe-area-inset-bottom) + var(--spacing-md));
}
.b-chat[data-keyboard] {
  --b-dock-gap: var(--spacing-sm);
}

/* ------------------------------------------------------------------ thread */

.b-chat__list {
  position: absolute;
  inset: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}
/* The room the floating chrome needs belongs to the thread itself, not to the
   scroller: a scroller's own bottom padding is not always scrollable (WebKit). */
.b-chat__thread,
.b-chat__loading,
.b-chat__state {
  padding-top: calc(env(safe-area-inset-top) + 56px);
  padding-bottom: calc(var(--b-dock-gap) + var(--b-dock, 76px) + var(--spacing-md));
}
.b-chat__thread {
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
.b-chat__msg {
  padding-top: var(--spacing-sm);
}
.b-chat__msg--follows {
  padding-top: var(--spacing-xs);
}
.b-chat__day {
  padding: var(--spacing-md) 0 var(--spacing-xs);
  text-align: center;
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  color: var(--color-ink-faint);
}
.b-chat__older {
  display: flex;
  justify-content: center;
  padding: var(--spacing-sm) 0;
}
.b-chat__olderRetry {
  min-height: var(--size-touch);
  border: 0;
  background: none;
  font-size: var(--text-caption);
  color: var(--color-accent);
}
.b-chat__olderLoading {
  font-size: var(--text-caption);
  color: var(--color-ink-faint);
}

/* ------------------------------------------------------------------- stage */

.b-chat__stage {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  isolation: isolate;
  padding: var(--spacing-lg) 0 var(--spacing-xl);
  text-align: center;
}
.b-chat__glow {
  /* No gradient (the owner: gradients look poor in a light-only app). */
  display: none;
  position: absolute;
  top: -140px;
  right: -80px;
  left: -80px;
  z-index: -1;
  height: 460px;
  background: radial-gradient(62% 64% at 50% 44%, color-mix(in srgb, var(--b-tint) 72%, transparent), transparent);
  pointer-events: none;
}
.b-chat__stage-name {
  margin: var(--spacing-rule) 0 0;
  font-family: var(--font-serif);
  font-size: var(--text-title);
  line-height: var(--text-title--line-height);
  font-style: italic;
  font-weight: 500;
  color: var(--color-ink);
}
.b-chat__stage-meta {
  margin: 2px 0 0;
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  color: var(--color-ink-muted);
}
.b-chat__bond {
  display: inline-flex;
  align-items: center;
  gap: var(--spacing-rule);
  margin-top: var(--spacing-md);
  padding: var(--spacing-sm) var(--spacing-md) var(--spacing-sm) var(--spacing-sm);
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--color-surface-lowest) 72%, transparent);
  -webkit-backdrop-filter: blur(18px) saturate(1.6);
  backdrop-filter: blur(18px) saturate(1.6);
  box-shadow:
    inset 0 0 0 0.5px color-mix(in srgb, var(--color-ink) 14%, transparent),
    0 10px 24px color-mix(in srgb, var(--color-ink) 10%, transparent);
}
.b-chat__bond-text {
  display: flex;
  flex-direction: column;
  text-align: left;
}
.b-chat__bond-label {
  font-size: var(--text-overline);
  line-height: var(--text-overline--line-height);
  letter-spacing: var(--tracking-overline);
  text-transform: uppercase;
  color: var(--color-ink-faint);
}
.b-chat__bond-lead {
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  color: var(--color-ink);
}
.b-chat__bond-title {
  font-family: var(--font-serif);
  font-style: italic;
  font-size: var(--text-label);
  line-height: var(--text-label--line-height);
  color: var(--color-ink);
}

/* -------------------------------------------------------- floating chrome */

.b-chat__veil {
  position: absolute;
  top: 0;
  right: 0;
  left: 0;
  z-index: 4;
  height: calc(env(safe-area-inset-top) + 64px);
  background: linear-gradient(var(--color-surface), transparent);
  pointer-events: none;
}
.b-chat__top {
  position: absolute;
  top: calc(env(safe-area-inset-top) + var(--spacing-sm));
  right: calc(env(safe-area-inset-right) + var(--spacing-sm));
  left: calc(env(safe-area-inset-left) + var(--spacing-sm));
  z-index: 6;
  display: flex;
  align-items: center;
  gap: var(--spacing-sm);
}
.b-chat__center {
  display: flex;
  flex: 1;
  min-width: 0;
  justify-content: center;
}
.b-chat__round {
  display: inline-flex;
  width: var(--size-touch);
  height: var(--size-touch);
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  color: var(--color-ink);
}
.b-chat__glass,
.b-chat__round--menu :deep(button) {
  display: flex;
  width: 40px;
  height: 40px;
  min-width: 0;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-pill);
  color: var(--color-ink);
  background: color-mix(in srgb, var(--color-surface-lowest) 72%, transparent);
  -webkit-backdrop-filter: blur(18px) saturate(1.6);
  backdrop-filter: blur(18px) saturate(1.6);
  box-shadow:
    inset 0 0 0 0.5px color-mix(in srgb, var(--color-ink) 14%, transparent),
    0 6px 18px color-mix(in srgb, var(--color-ink) 10%, transparent);
}
.b-chat__pill {
  display: inline-flex;
  max-width: 100%;
  height: 40px;
  align-items: center;
  gap: var(--spacing-sm);
  padding: 0 14px 0 4px;
  border: 0;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--color-surface-lowest) 72%, transparent);
  -webkit-backdrop-filter: blur(18px) saturate(1.6);
  backdrop-filter: blur(18px) saturate(1.6);
  box-shadow:
    inset 0 0 0 0.5px color-mix(in srgb, var(--color-ink) 14%, transparent),
    0 6px 18px color-mix(in srgb, var(--color-ink) 10%, transparent);
}
.b-chat__pill:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 2px;
}
.b-chat__pill-name {
  overflow: hidden;
  font-family: var(--font-serif);
  font-size: var(--text-body);
  font-style: italic;
  font-weight: 500;
  color: var(--color-ink);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.b-chat__pill-name--departed {
  color: var(--color-ink-muted);
}
.b-pill-enter-active {
  transition:
    opacity var(--duration-standard) ease-out,
    transform var(--duration-standard) ease-out;
}
.b-pill-leave-active {
  transition:
    opacity var(--duration-exit) ease-in,
    transform var(--duration-exit) ease-in;
}
.b-pill-enter-from,
.b-pill-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

.b-chat__offline {
  position: absolute;
  top: calc(env(safe-area-inset-top) + 60px);
  right: 0;
  left: 0;
  z-index: 5;
  margin: 0 auto;
  width: fit-content;
  max-width: 88%;
  padding: 6px var(--spacing-md);
  border-radius: var(--radius-pill);
  text-align: center;
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  color: var(--color-ink-muted);
  background: color-mix(in srgb, var(--color-surface-lowest) 80%, transparent);
  -webkit-backdrop-filter: blur(18px) saturate(1.6);
  backdrop-filter: blur(18px) saturate(1.6);
  box-shadow:
    inset 0 0 0 0.5px color-mix(in srgb, var(--color-ink) 14%, transparent),
    0 6px 18px color-mix(in srgb, var(--color-ink) 10%, transparent);
}
/* The offline line comes and goes with a crossfade (docs/MOTION.md). */
.b-chat-offline-enter-active {
  transition: opacity var(--duration-standard) ease-out;
}
.b-chat-offline-leave-active {
  transition: opacity var(--duration-exit) ease-in;
}
.b-chat-offline-enter-from,
.b-chat-offline-leave-to {
  opacity: 0;
}

/* ---------------------------------------------------------------- composer */

.b-chat__dock {
  position: absolute;
  right: calc(env(safe-area-inset-right) + 12px);
  bottom: var(--b-dock-gap);
  left: calc(env(safe-area-inset-left) + 12px);
  z-index: 6;
}
.b-chat__dock-inner {
  max-width: var(--size-max-content);
  margin: 0 auto;
}
.b-chat__mediaError {
  margin: 0 0 var(--spacing-sm);
  text-align: center;
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  color: var(--color-error);
}
.b-chat__readOnly {
  margin: 0;
  padding: var(--spacing-rule) var(--spacing-md);
  border-radius: var(--radius-lg);
  text-align: center;
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  color: var(--color-ink-muted);
  background: color-mix(in srgb, var(--color-surface-lowest) 72%, transparent);
  -webkit-backdrop-filter: blur(18px) saturate(1.6);
  backdrop-filter: blur(18px) saturate(1.6);
  box-shadow:
    inset 0 0 0 0.5px color-mix(in srgb, var(--color-ink) 14%, transparent),
    0 10px 24px color-mix(in srgb, var(--color-ink) 10%, transparent);
}

/* ------------------------------------------------------- loading and error */

.b-chat__loading {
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
.b-chat__bar {
  height: var(--spacing-xxl);
  border-radius: var(--radius-bubble);
}
.b-chat__bar--in {
  width: 60%;
  background: var(--color-surface-low);
}
.b-chat__bar--out {
  width: 50%;
  align-self: flex-end;
  background: var(--color-surface-high);
}
.b-chat__bar--short {
  width: 66%;
}
.b-chat__state {
  max-width: var(--size-max-content);
  margin: 0 auto;
}
.b-chat__state--error {
  display: flex;
  flex-direction: column;
  gap: var(--spacing-md);
  padding-right: var(--spacing-md);
  padding-left: var(--spacing-md);
}
</style>
