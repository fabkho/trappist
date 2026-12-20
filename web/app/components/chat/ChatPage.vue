<script setup lang="ts">
import { chat } from '~/copy/chat'
import { groups as groupsCopy } from '~/copy/groups'
import { communities as communityCopy } from '~/copy/communities'
import { andSentence, reasonSentence, sentenceParts, matching as matchingCopy } from '~/copy/matching'
import { member as memberCopy } from '~/copy/member'
import { safety as safetyCopy } from '~/copy/safety'
import { DELETED_MEMBER_NAME, isFromDeletedMember, MESSAGE_MAX, systemText, type ReactionEmoji } from '~/data/chat'
import { firstName } from '~/data/groups'
import { REACTIONS } from '~/data/reactions'
import { PHOTO_ACCEPT } from '~/data/chatPhoto'
import { VOICE_MAX_MS } from '~/data/chatVoice'
import type { PreparedVoice } from '~/data/chatVoice'
import { GIF_FEEDS, TOPIC_QUERIES, type GifItem } from '~/data/klipy'
import { coverFrom, reasonBook, type Reason } from '~/data/matching'
import type { MemberProfile } from '~/data/members'
import { bookOfMoment } from '~/data/bookMoment'
import { useChatStore, type ChatItem, type ItemBook } from '~/stores/chat'
import { useThread } from '#layers/chat/app/composables/useThread'
import { useProfileStore } from '~/stores/profile'
import { useSafetyStore } from '~/stores/safety'
import { messageActions } from '~/utils/messageActions'
import { buddyRead as buddyCopy } from '~/copy/buddyRead'
import { useBuddyReadStore } from '~/stores/buddyRead'
import { useBuddyRead } from '#layers/chat/app/composables/useBuddyRead'
import type { BookDraftBook } from '~/data/bookMoment'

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
//   bottom (UiComposer), with Foto, GIF and Nummer teilen floating above it (and the microphone in place of send while the field is empty);
//   they fold away while the field has the keyboard. The thread ends behind the
//   composer and under the bar: opaque `floor` and `veil`, so no bubble shows
//   through the gaps between the glass (r8).
// * Bubbles (docs/DESIGN.md §6): hers a raised paper card, mine ink with on-ink
//   type, the small corner only on the last message of a run (`UiBubble`
//   `endsRun`, decided by the thread from `sameRun`). The marks under them are set in the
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
// The same page is a chapter's thread (G12) at `/friends/<conversation>/lesen/<buddyRead>/<position>`: the chat page in chapter mode.
// It lives in a component, mounted by two thin pages (`pages/friends/[id].vue` and `pages/lesen-kapitel.vue`), because one route
// record cannot have an alias with more params than its own.

const route = useRoute()
const router = useRouter()
const store = useChatStore()

const id = computed(() => String(route.params.id))

// ---------------------------------------------------------- chapter mode (G12)

const buddy = useBuddyReadStore()
const readId = computed(() => (route.params.read ? String(route.params.read) : null))
const chapterMode = computed(() => readId.value !== null)
const read = computed(() => (readId.value ? (buddy.reads[readId.value] ?? null) : null))
const readFailure = computed(() => (readId.value ? (buddy.failures[readId.value] ?? null) : null))
const chapter = computed(() => read.value?.chapters.find((c) => c.position === Number(route.params.position)) ?? null)
const buddyView = useBuddyRead(read, { peeked: buddy.peeked, version: () => buddy.peekTick })
// The address says a position (`/lesen/<read>/<position>`), and an admin may insert a chapter in front of the one she is reading
// (`buddy_read.changed` reads the screen again): the thread stays the chapter she opened, its address moves with it.
const openedChapter = ref<{ read: string; id: string } | null>(null)
// A new address is a new chapter; the one that is there once the read is loaded is the chapter she opened.
watch(
  () => [readId.value, route.params.position] as const,
  ([rid]) => {
    openedChapter.value = rid && chapter.value ? { read: rid, id: chapter.value.id } : null
  },
  { flush: 'sync' },
)
watch(
  () => chapter.value?.id,
  (cid) => {
    if (cid && readId.value && !openedChapter.value) openedChapter.value = { read: readId.value, id: cid }
  },
  { immediate: true },
)
watch(
  () => read.value?.chapters.map((c) => `${c.id}:${c.position}`).join(),
  () => {
    const opened = openedChapter.value
    const now = opened && opened.read === readId.value ? read.value?.chapters.find((c) => c.id === opened.id) : null
    if (now && now.position !== Number(route.params.position)) void navigateTo(`/friends/${id.value}/lesen/${opened!.read}/${now.position}`, { replace: true })
  },
)
const chapterLabel = computed(() => (chapter.value ? buddyCopy.chapterName(chapter.value) : ''))
/** What the question in front of a veiled thread calls it: never a title that may spoil. */
const veiledLabel = computed(() => (chapter.value ? buddyCopy.veiledName(chapter.value) : ''))
/** The chapter her marker stands on: the sentence „Du bist bis …“ says its title. */
const markerTitle = computed(() => chapterAt(read.value?.chapters ?? [], buddyView.marker.value)?.title ?? null)
/** She may not comment: an archived read is read-only. */
const archived = computed(() => chapterMode.value && read.value?.status === 'archived')

watch(
  [id, readId],
  ([, rid]) => {
    if (rid) void buddy.load(rid)
  },
  { immediate: true },
)
watch(
  [id, readId, () => chapter.value?.id ?? null],
  ([conversation, rid, chapterId]) => {
    if (!rid) return void store.open(conversation)
    if (chapterId) void store.open(conversation, chapterId)
  },
  { immediate: true },
)
onBeforeUnmount(() => store.close())

/** The page's name: the other member's (1:1), the group's, or a chapter's. */
const pageTitle = computed(() => {
  if (chapterMode.value) return chapter.value && read.value ? buddyCopy.thread.pageTitle(chapterLabel.value, read.value.book.title) : buddyCopy.name
  return store.group
    ? groupsCopy.head.title(store.group.name, store.group.visibility ?? 'private')
    : chat.title(store.info?.name ?? null)
})
useHead(() => ({ title: pageTitle.value }))

/** A public group is a community: „Community-Info“, its own left notice, no buddy-read read. */
const isCommunity = computed(() => store.group?.visibility === 'public')
const groupInfoLabel = computed(() => (isCommunity.value ? communityCopy.head.info : groupsCopy.head.info))
const groupLeftNotice = computed(() => (isCommunity.value ? communityCopy.head.left : groupsCopy.head.left))

/** What she has typed and not sent, per thread: the chat's and each chapter's apart. */
const draftKey = computed(() => (chapterMode.value ? `${id.value}#${chapter.value?.id ?? ''}` : id.value))
const draft = computed({
  get: () => store.drafts[draftKey.value] ?? '',
  set: (value: string) => (store.drafts[draftKey.value] = value),
})

// The thread's frame is UiChatThread (@fabkho/ui); the app says what one run is.
const now = ref(new Date())
const thread = useTemplateRef<{ scroller: HTMLElement | null; stick: () => void; toNewest: () => void; jumpTo: (id: string) => Promise<void> }>('thread')
// A 1:1's runs are hers and mine; a group's are one member's each (the layer's `sameRun`), a name over the first bubble and
// a face beside the last of a run.
const groupThread = useThread(() => store.items, { me: () => store.me })
const sameRun = (before: ChatItem, item: ChatItem) =>
  store.group ? groupThread.sameRun(before, item) : before.kind !== 'system' && item.kind !== 'system' && before.mine === item.mine

// ------------------------------------------------------------- the top bar

function openProfile() {
  const memberId = store.direct?.memberId
  if (memberId) void router.replace({ query: { ...route.query, mitglied: memberId } })
}

/** Up to Friends, the chat's parent, never back through history; a chapter's thread goes up to its buddy read. */
function back() {
  void navigateTo(chapterMode.value ? `/friends/${id.value}/lesen/${readId.value}` : '/friends')
}

const safety = useSafetyStore()
/** The ⋯: block or report her, this conversation going along with a report. */
function openMenu() {
  const info = store.direct
  if (!info?.memberId) return
  safety.start({ memberId: info.memberId, name: info.name, conversationId: id.value })
}

/** „Melden“ in a group message's bar (D7): straight to the report sheet, the message and its sender going along. */
function onAction(actionId: string, key: string) {
  const item = store.items.find((one) => one.key === key)
  if (actionId !== 'report' || !item?.id || !item.senderId) return
  safety.startReport({
    memberId: item.senderId,
    name: senderOf(item) ?? groupsCopy.thread.unknownSender,
    conversationId: id.value,
    messageId: item.id,
  })
}

// ------------------------------------------------------------------- head

/** The head stands above the first message, once the beginning of the conversation is there. */
const headShown = computed(() => view.value === 'ready' && !!store.info && !store.thread?.hasMore)
const unavailableText = computed(() => (chapterMode.value ? (readFailure.value ?? buddyCopy.screen.unavailableChapter) : (store.error ?? '')))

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
  () => [store.direct?.memberId, store.direct?.departed, store.direct?.isHost] as const,
  ([memberId, departed, isHost]) => {
    if (memberId && !departed) void store.loadCompanion(memberId, !!isHost)
  },
  { immediate: true },
)
const companion = computed(() => (store.direct?.memberId ? (store.companions[store.direct.memberId] ?? null) : null))
const her = computed<MemberProfile | null>(() => companion.value?.profile ?? null)
const shared = computed<Reason[]>(() => companion.value?.shared ?? [])

/**
 * The screen as it shows: the thread waits for the head's data (her town, what
 * connects you) while the head is part of it, so the head appears once, in its
 * final shape, where its placeholder stood, and nothing moves after it (the
 * owner, test round 2). A conversation that begins further back shows at once.
 */
const view = computed(() => {
  if (chapterMode.value) {
    // The chapter is known once the buddy read is: a missing one is „nicht mehr da“, a veiled one asks first.
    if (!chapter.value) return read.value || readFailure.value ? 'unavailable' : 'loading'
    if (!buddy.chapterOpen(chapter.value.id)) return 'veiled'
    if (store.chapterId !== chapter.value.id) return 'loading'
  }
  if (store.status !== 'ready') return store.status
  const info = store.direct
  if (!info || store.thread?.hasMore || !info.memberId || info.departed) return 'ready'
  return companion.value ? 'ready' : 'loading'
})

/** The mono line under her name: where she lives, and since when you write. */
const headMeta = computed(() => {
  const parts = [her.value?.city ?? null]
  if (!store.direct?.isHost && since.value) parts.push(chat.since(since.value))
  return parts.filter(Boolean).join(' · ')
})

const profile = useProfileStore()

/** „Was euch verbindet“: the strongest reason (its title in the serif), the next run on, the book's cover. */
const bond = computed(() => {
  const reasons = shared.value.filter((r) => r.kind !== 'spark').slice(0, 2)
  if (!reasons[0] || store.direct?.isHost) return null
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

// ---------------------------------------------------------------- head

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
    root: thread.value?.scroller ?? null,
    rootMargin: '-72px 0px 0px 0px',
  })
  headWatcher.observe(el)
})
onBeforeUnmount(() => headWatcher?.disconnect())

const titleShown = computed(() => view.value === 'ready' && !!store.info && !(headShown.value && headOnScreen.value))

const composer = useTemplateRef<{ focus: () => void; blur: () => void }>('composer')

// ----------------------------------------------------------- visibility

function onVisibility() {
  store.setVisible(document.visibilityState === 'visible')
}

onMounted(() => {
  document.addEventListener('visibilitychange', onVisibility)
  onVisibility()
})
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisibility)
  store.setVisible(false)
})

// --------------------------------------------------------------- actions

function send() {
  if (store.send(draft.value)) {
    draft.value = ''
    thread.value?.stick()
  }
}

const phoneOpen = ref(false)
/** „Lesestand teilen“ (G7), and the book a tap on a card opened (the profile's book sheet). */
const bookSheetOpen = ref(false)
const bookShown = ref<ItemBook | null>(null)
const bookOpen = computed({
  get: () => bookShown.value !== null,
  set: (open: boolean) => !open && (bookShown.value = null),
})
// The sheet keeps its book through the exit motion.
const bookKept = ref<ItemBook | null>(null)
watch(bookShown, (next) => next && (bookKept.value = next))
// Her stored number is asked for while the chat opens, so "Nummer teilen" opens
// straight on its step and its field can take the keyboard in the same tap.
watch(
  () => view.value === 'ready' && !!store.direct && !store.direct.departed,
  (ready) => ready && void store.loadOwnPhone(),
  { immediate: true },
)

// ------------------------------------------------------- photos and GIFs

const gifOpen = ref(false)
/** Why a picked photo could not be sent (shown over the composer until the next try). */
const mediaError = ref<string | null>(null)
const photoInput = useTemplateRef<HTMLInputElement>('photoInput')
/** The measured composer dock (rail + capsule): the GIF palette sits above all of it. */
const composerDock = useTemplateRef<HTMLElement>('composerDock')

async function sendPhoto(file: File) {
  mediaError.value = null
  mediaError.value = await store.sendPhoto(file)
}

/** The rail's Photo chip opens the gallery input (the input itself stays out of the tab order). */
function openPhotoPicker() {
  mediaError.value = null
  photoInput.value?.click()
}

async function photoPicked(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0] ?? null
  input.value = ''
  if (file) await sendPhoto(file)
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

/** The chapter's spoiler toggle lives on the rail; the store holds the per-draft flag and resets it after a send. */
const railSpoiler = computed({
  get: () => store.spoilerNext,
  set: (on: boolean) => {
    store.spoilerNext = on
  },
})

const gifFeeds = GIF_FEEDS.map((key) => ({
  key,
  label: chat.gifPicker.feeds[key],
  query: key === 'trending' ? '' : TOPIC_QUERIES[key],
  icon: key === 'trending' ? ('trendingUp' as const) : ('book' as const),
}))
const searchGifs = (q: string, page: number, feed: string) => store.gifs(q, page, feed)

function sendGif(gif: GifItem) {
  // The palette fades out after picking: a second tap in the fade must not send again.
  if (!gifOpen.value) return
  gifOpen.value = false
  store.sendGif(gif)
}

// Her own picture sent: the thread goes to the newest.
watch(
  () => store.sentAt,
  () => thread.value?.toNewest(),
)

// ------------------------------------------------------------- answering

/**
 * Answering one message (owner's round r10, as in WhatsApp). The store holds the
 * message she answers (the composer's quote bar and the next send take it); here
 * is what needs the screen: the ✕ puts the focus back in the field, and a tap on
 * a quote finds the original in the thread — paging it in when it is older than
 * what she has loaded — and lights it up for a moment (docs/MOTION.md, "Quote").
 */

/** The swipe on a bubble, or the bar's „Antworten“: she answers that message. */
function startReply(key: string) {
  const item = store.items.find((one) => one.key === key)
  if (!item || !store.startReply(item)) return
  // She is about to write: the field takes the keyboard, as in WhatsApp.
  void nextTick(() => composer.value?.focus())
}

/** A tap on the quote inside a bubble: the thread finds the message it names and lights it up. */
function openQuote(id: string) {
  void thread.value?.jumpTo(id)
}

// ------------------------------------------------------------- reactions

const canReact = computed(() => view.value === 'ready' && !!store.info && !store.direct?.departed && !store.group?.left)
async function react(messageId: string, emoji: string) {
  mediaError.value = null
  if (!(await store.react(messageId, emoji as ReactionEmoji))) mediaError.value = chat.reactions.failed
}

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
  store.direct ? chat.openProfile(store.direct.isHost ? `${store.direct.name}, ${memberCopy.host}` : store.direct.name) : '',
)

// ------------------------------------------------------------------ a group

/** The group's info sheet (members, leave); opened from the top bar's „Gruppeninfo“. */
const infoOpen = ref(false)

/** Who wrote a message of a group, for the name over a run and for the screen reader; null for hers (and in a 1:1). */
function senderOf(item: ChatItem): string | null {
  if (!store.group || item.mine || item.kind === 'system') return null
  if (item.senderId === null) return DELETED_MEMBER_NAME
  const member = store.authorById.get(item.senderId)
  return member ? firstName(member.name) : groupsCopy.thread.unknownSender
}

/** The member a bubble's face draws: one who left keeps hers (D8); a deleted account or somebody the database does not tell has none. */
const memberOf = (item: ChatItem) => (item.senderId ? (store.authorById.get(item.senderId) ?? null) : null)

/** She left the group from its info: up to Friends, where the row is gone. */
function leftGroup() {
  void router.replace('/friends')
}

// ------------------------------------------------------- buddy reads (G12)

// The pill needs the group's reads; the thread itself needs nothing but its chapter.
watch(
  () => (store.group && store.group.visibility !== 'public' && !chapterMode.value ? id.value : null),
  (conversation) => {
    if (conversation) void buddy.loadList(conversation)
  },
  { immediate: true },
)

function openRead(readIdToOpen: string) {
  void navigateTo(`/friends/${id.value}/lesen/${readIdToOpen}`)
}

/** The title of the buddy read a `buddy_read_started` line names, once the group's list is there. */
const buddyTitleOf = (buddyReadId: string | null | undefined) => (buddyReadId ? (buddy.lists[id.value]?.find((r) => r.id === buddyReadId)?.book.title ?? null) : null)

/**
 * A card in the group chat that points at a chapter (`book.chapter_id`) reads „Kapitel 7“ and opens that thread, under the same veil: past
 * her marker the thread asks first. The number is known once the group's buddy reads are loaded (`loadReadsOf`, a few reads).
 */
const chapterLinkOf = (book: ItemBook): string | null => {
  const found = book.chapterId ? buddy.chapterOf(book.chapterId) : null
  return found ? buddyCopy.card.chapter(found.chapter.title) : null
}
function openChapterOf(book: ItemBook) {
  const found = book.chapterId ? buddy.chapterOf(book.chapterId) : null
  if (found) void navigateTo(`/friends/${id.value}/lesen/${found.read.id}/${found.chapter.position}`)
}
const cardChapters = computed(() => store.items.some((item) => item.book?.chapterId && !buddy.chapterOf(item.book.chapterId)))
watch(
  () => (store.group && store.group.visibility !== 'public' && !chapterMode.value && cardChapters.value ? id.value : null),
  (conversation) => {
    if (conversation) void buddy.loadReadsOf(conversation)
  },
  { immediate: true },
)

/** „Trotzdem öffnen“ on a veiled chapter reached by its address (a push, a card): remembered, the marker stays. */
function peekHere() {
  if (chapter.value) buddy.peek(chapter.value.id)
}

/** „Kapitel 7 gelesen“ at the foot of a thread opened ahead of her marker. */
const markerBusy = ref(false)
const offersMarker = computed(() => !!chapter.value && !archived.value && view.value === 'ready' && buddyView.offersMarker(chapter.value))
const markerLabel = computed(() => (chapter.value?.kind === 'end' ? buddyCopy.thread.readWhole : buddyCopy.thread.read(chapter.value?.title ?? '')))
async function markReadThrough() {
  if (!chapter.value || !readId.value || markerBusy.value) return
  markerBusy.value = true
  const error = await buddy.setMarker(readId.value, buddyView.markerFor(chapter.value))
  markerBusy.value = false
  if (error) mediaError.value = error
}

/** The „Stelle“ chip's sheet: the buddy read's book, prefilled. */
const quoteBook = computed<BookDraftBook | null>(() =>
  read.value ? { title: read.value.book.title, author: read.value.book.author ?? '', source: null, isbn: read.value.book.isbn, blurb: null } : null,
)
</script>

<template>
  <!-- The page is the one landmark: the thread, the head's buttons and the composer all sit in `main`. The
       UiChatThread is fixed to the screen, so the wrapper takes no room. The h1 is the page's name for
       assistive tech (the head draws her name as a button). -->
  <main>
    <h1 class="sr-only">{{ pageTitle }}</h1>
    <UiChatThread
      ref="thread"
      :items="store.items"
      :status="view"
      :same-run="sameRun"
      :has-more="!!store.thread?.hasMore"
      :older-status="store.olderStatus"
      :load-older="store.loadOlder"
      :label="pageTitle"
      :author="store.direct?.name ?? null"
      :conversation-key="store.key ?? id"
      :offline="store.offline"
      :error="mediaError"
      :notice="store.direct?.departed ? chat.departed.readOnly : store.group?.left ? groupLeftNotice : archived ? buddyCopy.thread.archived : null"
      :head-shown="headShown"
    >
      <template #loading-head>
        <!-- The head's placeholder, in the head's own boxes: her face, her name, the mono line. -->
        <div class="head" data-testid="chat.stageSkeleton">
          <span class="who">
            <UiSkeleton class="size-(--size-cover-md) rounded-pill" />
            <span class="name"><UiSkeleton class="ghost-name" :wave="0.15" /></span>
          </span>
          <span class="ghost-line mt-sm"><UiSkeleton class="ghost-meta" :wave="0.3" /></span>
        </div>
      </template>

      <!-- The pill: the group's active buddy reads, counts and names only (G12). -->
      <template v-if="store.group && store.group.visibility !== 'public' && !chapterMode && buddy.activeOf(id).length" #banner>
        <BuddyReadPill :reads="buddy.activeOf(id)" @open="openRead" />
      </template>

      <template #state>
        <div v-if="view === 'veiled'" class="stateError" data-testid="buddy.veiled">
          <UiEmptyState screen="buddy" :title="buddyCopy.peek.title(veiledLabel)" :text="buddyCopy.peek.text(markerTitle)">
            <div class="flex flex-col gap-sm">
              <UiButton size="md" data-testid="buddy.veiledOpen" @click="peekHere">{{ buddyCopy.peek.confirm }}</UiButton>
              <UiButton tone="secondary" size="md" data-testid="buddy.veiledBack" @click="back">{{ buddyCopy.peek.cancel }}</UiButton>
            </div>
          </UiEmptyState>
        </div>
        <div v-else-if="view === 'unavailable'" data-testid="chat.unavailable">
          <UiEmptyState screen="chat" :title="unavailableText" :text="chat.unavailable.text">
            <UiButton size="md" data-testid="chat.toInbox" @click="router.replace(chapterMode ? `/friends/${id}` : '/friends')">{{ chat.unavailable.back }}</UiButton>
          </UiEmptyState>
        </div>
        <div v-else class="stateError" data-testid="chat.loadError">
          <ErrorBanner>{{ store.error }}</ErrorBanner>
          <UiButton tone="secondary" size="md" data-testid="chat.reload" @click="store.open(id, chapter?.id ?? null)">
            {{ chat.loadFailed.retry }}
          </UiButton>
        </div>
      </template>

      <template #head>
        <!-- The head: the conversation begins with her, as a book page begins with its cover. -->
        <div ref="head" class="head" data-testid="chat.stage">
          <UiAmbient :colors="null" />
          <BuddyChapterHead v-if="chapterMode && chapter && read" :label="chapterLabel" :title="chapter.title" :book="read.book" :count="chapter.count" />
          <ChatGroupHead v-else-if="store.group" :info="store.group" :me="store.me" />
          <template v-else>
            <span v-if="store.direct!.departed" class="who" data-testid="chat.profile" data-departed="true">
              <MemberAvatar :member-id="null" :name="store.direct!.name" size="xl" solid />
              <span class="name text-ink-muted" data-testid="chat.name">{{ store.direct!.name }}</span>
            </span>
            <button v-else type="button" class="who" data-testid="chat.profile" @click="openProfile">
              <MemberAvatar :member-id="store.direct!.memberId" :name="store.direct!.name" :photo="store.direct!.avatarUrl" size="xl" solid />
              <span class="name">
                <span class="truncate" data-testid="chat.name">{{ store.direct!.name }}</span>
                <MemberHostBadge v-if="store.direct!.isHost" />
              </span>
              <span class="sr-only">{{ chat.openProfileHint }}</span>
            </button>
            <p v-if="store.direct!.departed" class="figures relative mt-sm text-meta text-ink-faint">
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
          </template>
        </div>
      </template>

      <template #message="{ item, signed, endsRun, reacting, placement, highlight, openReactions, closeReactions }">
        <!-- A system line: centred, quiet, no bubble. -->
        <ChatSystemLine
          :visibility="store.group.visibility"
          v-if="item.kind === 'system' && store.group"
          :class="store.fresh.has(item.key) ? 'chat-arrive' : ''"
          :body="item.body"
          :actor-id="item.actorId"
          :subject-id="item.subjectId"
          :members="[...store.authorById.values()]"
          :me="store.me"
          :book="item.body === 'buddy_read_started' ? buddyTitleOf(item.buddyReadId) : (store.group.book?.title ?? null)"
        />
        <p
          v-else-if="item.kind === 'system'"
          class="system px-lg py-xs text-center text-caption text-ink-faint"
          :class="store.fresh.has(item.key) ? 'chat-arrive' : ''"
          data-testid="chat.system"
        >
          {{ systemText(item.body) }}
        </p>
        <!-- The Orga hid it (D7): the others read this line instead; its author reads hers, with the line under it. -->
        <p
          v-else-if="item.hidden && !item.mine"
          class="system px-lg py-xs text-center text-caption text-ink-faint"
          :class="store.fresh.has(item.key) ? 'chat-arrive' : ''"
          data-testid="chat.hidden"
        >
          {{ safetyCopy.message.hidden }}
        </p>
        <UiBubble
          v-else
          :item="item"
          :quote="item.quote"
          :highlight="highlight"
          :read="item.key === store.readKey"
          :fresh="store.fresh.has(item.key)"
          :signed="signed"
          :author="store.group ? senderOf(item) : (store.direct?.name ?? null)"
          :ends-run="endsRun"
          :can-react="canReact"
          :veiled="item.veiled"
          :actions="messageActions(item, { group: !!store.group, reportLabel: safetyCopy.message.report })"
          :emojis="REACTIONS"
          :reacting="reacting"
          :placement="placement"
          :wide="item.kind === 'phone_share' || (item.kind === 'book' && !!item.book)"
          :data-departed="isFromDeletedMember(item) || undefined"
          @retry="store.retry"
          @reveal="store.reveal"
          @open="viewingKey = $event.key"
          @react-open="openReactions"
          @react-close="closeReactions"
          @react="react"
          @reply="startReply"
          @action="onAction"
          @quote-tap="openQuote"
          @media-failed="mediaFailed"
        >
          <template #sender="{ signed: first }">
            <!-- A group: the name over the first bubble of somebody else's run (DESIGN §2: ink-muted, medium, never coloured). -->
            <p v-if="store.group && first && senderOf(item)" class="px-xs pb-xs text-caption font-medium text-ink-muted" data-testid="chat.sender">
              {{ senderOf(item) }}
            </p>
            <p v-else-if="isFromDeletedMember(item) && first" class="px-xs pb-xs text-caption text-ink-faint" data-testid="chat.departedName">
              {{ DELETED_MEMBER_NAME }}
            </p>
          </template>
          <!-- A group: her face beside the last bubble of a run. -->
          <template v-if="store.group" #face>
            <MemberAvatar :member-id="item.senderId" :name="memberOf(item)?.name ?? null" :photo="memberOf(item)?.avatarUrl ?? null" size="xs" solid />
          </template>
          <template v-if="item.kind === 'phone_share'" #body="{ quote, tapQuote }">
            <ChatPhoneCard :number="item.body" :mine="item.mine">
              <UiQuote v-if="quote" class="mb-sm" :quote="quote" @tap="tapQuote" />
            </ChatPhoneCard>
          </template>
          <template v-else-if="item.kind === 'book' && item.book" #body="{ quote, tapQuote }">
            <ChatBookCard :book="item.book" :words="item.body" :chapter="chapterLinkOf(item.book)" @open="bookShown = item.book" @open-chapter="openChapterOf(item.book)">
              <UiQuote v-if="quote" class="mb-sm" :quote="quote" @tap="tapQuote" />
            </ChatBookCard>
          </template>
        </UiBubble>
        <p v-if="item.hidden && item.mine" class="px-lg pt-xs text-right text-caption text-ink-faint" data-testid="chat.hiddenOwn">
          {{ safetyCopy.message.hidden }}
        </p>
      </template>

      <template #top>
        <UiRoundButton class="pointer-events-auto" icon="back" :label="chat.back" data-testid="chat.back" @click="back" />

        <!-- Her name while the head is out of sight. The test ids are the head's while it is there. -->
        <Transition name="chat-title">
          <!-- A chapter's thread: its chapter, which is the page's own heading (not a button). -->
          <span v-if="chapterMode && titleShown" key="chapter" class="title" data-testid="buddy.threadBarTitle">
            <span class="truncate">{{ chapterLabel }}</span>
          </span>
          <span
            v-else-if="titleShown && store.direct?.departed"
            key="departed"
            class="title text-ink-muted"
            :data-testid="headShown ? undefined : 'chat.profile'"
            :data-departed="headShown ? undefined : 'true'"
          >
            <span class="truncate" :data-testid="headShown ? undefined : 'chat.name'">{{ store.direct!.name }}</span>
          </span>
          <!-- A group: its name, which opens its info. -->
          <button
            v-else-if="titleShown && store.group && !chapterMode"
            key="group"
            type="button"
            class="title pointer-events-auto"
            :aria-label="groupInfoLabel"
            :data-testid="headShown ? undefined : 'chat.profile'"
            @click="infoOpen = true"
          >
            <span class="truncate" :data-testid="headShown ? undefined : 'chat.name'">{{ store.group.name }}</span>
          </button>
          <button
            v-else-if="titleShown && !chapterMode"
            key="member"
            type="button"
            class="title pointer-events-auto"
            :aria-label="profileLabel"
            :data-testid="headShown ? undefined : 'chat.profile'"
            @click="openProfile"
          >
            <span class="truncate" :data-testid="headShown ? undefined : 'chat.name'">{{ store.direct!.name }}</span>
            <MemberHostBadge v-if="store.direct!.isHost" />
          </button>
        </Transition>

        <UiRoundButton
          v-if="store.direct?.memberId && !store.direct.departed"
          class="pointer-events-auto"
          icon="more"
          :label="safetyCopy.menuButton(store.direct.name)"
          aria-haspopup="dialog"
          data-testid="chat.menu"
          @click="openMenu"
        />
        <UiRoundButton
          v-else-if="store.group && !chapterMode"
          class="pointer-events-auto"
          icon="people"
          :label="groupInfoLabel"
          aria-haspopup="dialog"
          data-testid="group.infoButton"
          @click="infoOpen = true"
        />
        <span v-else class="size-(--size-touch)" aria-hidden="true" />
      </template>

      <template #composer>
        <div ref="composerDock">
          <!-- A thread opened ahead of her marker ends with „Kapitel 7 gelesen“: the marker moves, on her word only. -->
          <div v-if="offersMarker" class="mb-xs flex justify-center">
            <UiButton tone="secondary" size="md" :disabled="markerBusy" data-testid="buddy.markRead" @click="markReadThrough">{{ markerLabel }}</UiButton>
          </div>
          <!-- The shared rail above the capsule: the thread's own chips lead („Stelle“ + Spoiler in a chapter,
               „Lesestand“ and, in a 1:1, „Nummer teilen“ elsewhere), the Photo, GIF and (in a chapter) Spoiler
               tools follow. Always there in every chat kind; one 34 px row, scrolling sideways with a fade. -->
          <UiComposerRail
            v-model:spoiler="railSpoiler"
            :gif-open="gifOpen"
            :show-spoiler="chapterMode"
            @photo="openPhotoPicker"
            @gif="openGifs"
          >
            <template #lead>
              <UiComposerChip v-if="chapterMode" key="buddy-quote" class="tool" :label="buddyCopy.thread.quoteLabel" icon="quote" data-testid="buddy.quoteChip" @click="bookSheetOpen = true">
                {{ buddyCopy.thread.quote }}
              </UiComposerChip>
              <template v-else>
                <UiComposerChip key="share-book" class="tool" :label="chat.composer.shareBookLabel" icon="book" data-testid="chat.shareBook" @click="bookSheetOpen = true">
                  {{ chat.composer.shareBook }}
                </UiComposerChip>
                <UiComposerChip v-if="store.direct" key="share-phone" class="tool" :label="chat.composer.sharePhone" data-testid="chat.sharePhone" @click="phoneOpen = true">
                  <template #icon>
                    <!-- A handset, on the same grid. -->
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" :style="{ strokeWidth: 'var(--stroke-icon)' }" aria-hidden="true">
                      <path d="M6.2 4.5h2.4l1.5 3.6-1.8 1.4a10.5 10.5 0 0 0 4.7 4.7l1.4-1.8 3.6 1.5v2.4a1.6 1.6 0 0 1-1.8 1.6A13.8 13.8 0 0 1 4.6 6.3a1.6 1.6 0 0 1 1.6-1.8z" />
                    </svg>
                  </template>
                  {{ chat.composer.sharePhone }}
                </UiComposerChip>
              </template>
            </template>
          </UiComposerRail>
          <UiComposer
            ref="composer"
            v-model="draft"
            :voice-max-ms="chapterMode ? undefined : VOICE_MAX_MS"
            :placeholder="chapterMode ? buddyCopy.thread.placeholder : undefined"
            :max="MESSAGE_MAX"
            :quote="store.replyQuote"
            @send="send"
            @voice="sendVoice"
            @voice-error="mediaError = $event"
            @cancel-quote="store.cancelReply()"
          />
        </div>
      </template>

      <ChatPhoneSheet v-model:open="phoneOpen" />
      <ChatBookSheet
        v-model:open="bookSheetOpen"
        :initial-book="chapterMode ? quoteBook : null"
        :quote-only="chapterMode"
        :cover-path="read?.book.coverPath ?? null"
      />
      <ProfileBookSheet v-if="bookKept" v-model:open="bookOpen" :book="bookOfMoment(bookKept)" />
      <ChatGroupInfo v-if="store.group" v-model:open="infoOpen" :conversation-id="id" @left="leftGroup" />
      <UiGifPalette
        v-model:open="gifOpen"
        :dock="composerDock"
        :search="searchGifs"
        :feeds="gifFeeds"
        :placeholder="chat.gifPicker.placeholder"
        :hint="chat.gifPicker.hint"
        :close-label="chat.gifPicker.close"
        @pick="sendGif"
      >
        <template #attribution>
          <span class="text-caption text-ink-muted" data-testid="chat.klipyMark">{{ chat.gifPicker.poweredBy }} <strong class="brand">KLIPY</strong></span>
        </template>
      </UiGifPalette>
      <input
        ref="photoInput"
        type="file"
        :accept="PHOTO_ACCEPT"
        class="sr-only"
        tabindex="-1"
        aria-hidden="true"
        :aria-label="chat.composer.photoLabel"
        data-testid="chat.photoInput"
        @change="photoPicked"
      />
      <UiMediaViewer
        :open="!!viewing?.media?.url"
        :url="viewing?.media?.url ?? null"
        :label="viewingLabel"
        :dialog-label="chat.viewer.label"
        :close-label="chat.viewer.close"
        testid="chat.viewer"
        @close="viewingKey = null"
        @failed="mediaFailed(viewing?.media?.path)"
      />
      <MemberSheetHost />
    </UiChatThread>
  </main>
</template>

<style scoped>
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

/* The system line, as it was (UiBubble draws no system lines). */
.system {
  font-size: var(--text-caption);
  color: var(--color-ink-faint);
}
.stateError {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--spacing-md);
  padding-right: var(--spacing-md);
  padding-left: var(--spacing-md);
}
</style>
