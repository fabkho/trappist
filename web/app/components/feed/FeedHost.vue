<script setup lang="ts">
import { firstName } from '~/components/orga/format'
import { feed as copy } from '~/copy/feed'
import { feedBook } from '~/copy/feedBook'
import BookSearchPalette from '~/components/wizard/BookSearchPalette.vue'
import type { BookSuggestion } from '~/data/bookSearch'
import {
  blankPollOption,
  FEED_BODY_MAX,
  FEED_IMAGES_MAX,
  FEED_POLL_OPTIONS_MAX,
  FEED_POLL_OPTIONS_MIN,
  FEED_POLL_QUESTION_MAX,
  FEED_VISIBILITIES,
  dayOf,
  endsAtOf,
  optionText,
  type FeedKind,
  type FeedVisibility,
} from '~/data/feed'
import { PHOTO_ACCEPT } from '~/data/photo'
import { useFeedStore } from '~/stores/feed'
import { useOrgaStore } from '~/stores/orga'
import { useSafetyStore } from '~/stores/safety'

// Everything the Feed opens over its list, mounted once by the Feed's two pages: the composer (a `UiSheet`, the owner's
// choice over a page, mock e1: her words in the layer's text area, „Wer sieht das?“ always in view with the sentence
// what it means), the „⋯“ menu of a post, the questions before a delete or a hide (`UiConfirm`), and the sheet of who
// reacted — and, since wave F2, the comment's „⋯“ menu and the questions before its delete or hide. The state is the
// store's; this only draws it. A report and a block go on in `SafetyHost`.
const store = useFeedStore()
const safety = useSafetyStore()
const orga = useOrgaStore()
const router = useRouter()

// ------------------------------------------------------------------ composer

const editing = computed(() => store.composer.editing !== null)
const composerOpen = computed({
  get: () => store.composer.open,
  set: (open: boolean) => !open && store.closeComposer(),
})
const text = computed({
  get: () => store.composer.text,
  set: (value: string) => store.setText(value),
})
const visibility = computed({
  get: () => store.composer.visibility,
  set: (value: FeedVisibility) => (store.composer.visibility = value),
})
const KINDS = [
  { value: 'text', icon: 'quote' },
  { value: 'image', icon: 'camera' },
  { value: 'poll', icon: 'poll' },
  { value: 'book', icon: 'book' },
] as const satisfies ReadonlyArray<{ value: FeedKind; icon: 'quote' | 'camera' | 'poll' | 'book' }>
const photoPost = computed(() => store.composer.kind === 'image')
/** A book post (r10-feed-book): new, the book and its status's fields are `FeedBookFields`; changing one, her words only. */
const bookPost = computed(() => store.composer.kind === 'book')
/** A photo post she is changing: only its caption (the photos never change). */
const editingPhotos = computed(() => editing.value && photoPost.value)
const picker = ref<HTMLInputElement | null>(null)
const photoRoom = computed(() => FEED_IMAGES_MAX - store.composer.photos.length - store.composer.preparing)
function pickKind(kind: FeedKind) {
  store.setKind(kind)
  // The way to the gallery is one tap: choosing „Foto“ with none yet opens it.
  if (kind === 'image' && store.composer.photos.length === 0 && store.composer.preparing === 0) picker.value?.click()
}
function picked(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  // The same photo may be picked again later.
  input.value = ''
  void store.addPhotos(files)
}

// ------------------------------------------------------------------ the poll (wave F4)

const pollPost = computed(() => store.composer.kind === 'poll')
const poll = computed(() => store.composer.poll)
/** A poll she is changing: the question and the end time only; the answers stay as posted. */
const editingPoll = computed(() => editing.value && pollPost.value)
/** Votes exist: the question stays, the end time may only come earlier. */
const pollLocked = computed(() => editingPoll.value && store.composer.editing?.poll?.locked === true)
const pollEndsOn = computed({
  get: () => poll.value.endsOn,
  set: (on: boolean) => store.setPollEnds(on),
})
const pollQuestion = computed({
  get: () => poll.value.question,
  set: (value: string) => {
    poll.value.question = value.slice(0, FEED_POLL_QUESTION_MAX)
    store.composer.error = null
  },
})
const dayFormat = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'long' })
const pollDayText = computed(() => {
  const at = endsAtOf(poll.value.day, '12:00')
  return at ? dayFormat.format(at) : undefined
})
const today = dayOf(new Date())
const pollProblemText = computed(() => {
  const problem = store.pollProblem
  if (problem === 'duplicate') return copy.composer.poll.problems.duplicate
  if (problem === 'end') return editing.value ? copy.composer.poll.problems.endEdit : copy.composer.poll.problems.end
  return null
})
const pollRoom = computed(() => poll.value.options.length < FEED_POLL_OPTIONS_MAX)

function addPollOption() {
  if (!pollRoom.value) return
  poll.value.options.push(blankPollOption())
}
function removePollOption(index: number) {
  if (poll.value.options.length <= FEED_POLL_OPTIONS_MIN) return
  poll.value.options.splice(index, 1)
}
function setPollOptionLabel(index: number, value: string) {
  const o = poll.value.options[index]
  if (o) o.label = value.slice(0, 120)
  store.composer.error = null
}

/** The place the book search fills, while it is open. */
const searchingAt = ref<number | null>(null)
const paletteOpen = computed({
  get: () => searchingAt.value !== null,
  set: (open: boolean) => !open && (searchingAt.value = null),
})
function pickBook(book: BookSuggestion) {
  const o = searchingAt.value === null ? null : poll.value.options[searchingAt.value]
  if (!o) return
  o.book = { title: book.title, author: book.author, source: book.cover }
  o.label = ''
}
/** What she typed in the search, as it is: a book with only its title. */
function typedBook(title: string) {
  const o = searchingAt.value === null ? null : poll.value.options[searchingAt.value]
  if (!o) return
  o.book = { title, author: '', source: null }
  o.label = ''
}
function clearBook(index: number) {
  const o = poll.value.options[index]
  if (o) o.book = null
}

const why = computed(() => (visibility.value === 'all' ? copy.composer.whyAll : copy.composer.whyFriends))
const VISIBILITY = FEED_VISIBILITIES.map((value) => ({ value, label: copy.card.visibility[value], icon: value === 'all' ? 'globe' : 'people' }) as const)

// ---------------------------------------------------------------------- menu

const post = computed(() => store.menuFor)
// The sheet keeps its content through the exit motion.
const shown = ref<typeof store.menuFor>(null)
watch(post, (next) => next && (shown.value = next))
const menuOpen = computed({
  get: () => store.menuFor !== null,
  set: (open: boolean) => !open && store.closeMenu(),
})
const name = computed(() => shown.value?.authorName ?? '')
const mine = computed(() => shown.value?.mine === true)
/** Her call's group, as the store holds it now (the menu's snapshot goes stale after a closing). */
const callNow = computed(() => store.postById(shown.value?.id) ?? shown.value)
const chatOpen = computed(() => callNow.value?.book?.groupOpen === true)
function toggleChat(open: boolean) {
  const p = shown.value
  if (p) void store.setChatOpen(p, open).then(() => store.closeMenu())
}
const isOrga = computed(() => orga.isAdmin)
/** The Orga's rows: on any post; pinning only for „Alle“ and not hidden. */
const canPin = computed(() => shown.value != null && shown.value.visibility === 'all' && !shown.value.hidden)

function edit() {
  const p = shown.value
  if (p) store.openEdit(p)
}
/** Her open poll can be ended early. */
const canEndPoll = computed(() => shown.value?.mine === true && shown.value.poll != null && !shown.value.poll.closed && !shown.value.hidden)
function endPoll() {
  const p = shown.value
  if (p) store.ask({ kind: 'endPoll', post: p })
}
function remove() {
  const p = shown.value
  if (p) store.ask({ kind: 'delete', post: p })
}
function hide() {
  const p = shown.value
  if (p) store.ask({ kind: 'hide', post: p })
}
function pin() {
  const p = shown.value
  if (p) void store.setPinned(p, !p.pinned)
}
function report() {
  const p = shown.value
  if (!p) return
  store.closeMenu()
  safety.start({ memberId: p.authorId, name: p.authorName, conversationId: null, postId: p.id })
  safety.askReport()
}
function block() {
  const p = shown.value
  if (!p) return
  store.closeMenu()
  safety.start({ memberId: p.authorId, name: p.authorName, conversationId: null })
  safety.askBlock()
}

// ----------------------------------------------------------------- the questions

const asked = ref<typeof store.asking>(null)
watch(
  () => store.asking,
  (next) => next && (asked.value = next),
)
/** The question's subject while it is about a post (the sheet keeps its words through the exit motion). */
const askedPost = computed(() => (asked.value && 'post' in asked.value ? asked.value.post : null))
const askedComment = computed(() => (asked.value && 'comment' in asked.value ? asked.value.comment : null))
const deleteOpen = computed({
  get: () => store.asking?.kind === 'delete',
  set: (open: boolean) => !open && store.cancelAsk(),
})
const endOpen = computed({
  get: () => store.asking?.kind === 'endPoll',
  set: (open: boolean) => !open && store.cancelAsk(),
})
const hideOpen = computed({
  get: () => store.asking?.kind === 'hide',
  set: (open: boolean) => !open && store.cancelAsk(),
})
const askedName = computed(() => askedPost.value?.authorName ?? '')
const deleteText = computed(() => {
  const photos = (askedPost.value?.images.length ?? 0) > 0
  const isPoll = askedPost.value?.poll != null
  if (askedPost.value?.mine) return isPoll ? copy.deleteAsk.textPoll : photos ? copy.deleteAsk.textPhotos : copy.deleteAsk.text
  const who = firstName(askedName.value) || askedName.value
  if (isPoll) return copy.deleteAsk.orgaTextPoll(who)
  return photos ? copy.deleteAsk.orgaTextPhotos(who) : copy.deleteAsk.orgaText(who)
})

async function confirmDelete() {
  const wasOnDetail = store.detail?.id === askedPost.value?.id
  if ((await store.confirmDelete()) && wasOnDetail) void router.replace('/feed')
}
async function confirmHide() {
  const wasOnDetail = store.detail?.id === askedPost.value?.id
  if ((await store.confirmHide()) && wasOnDetail) void router.replace('/feed')
}

// ------------------------------------------------------------- the comment's menu

const commentFor = computed(() => store.commentMenuFor)
const shownComment = ref<typeof store.commentMenuFor>(null)
watch(commentFor, (next) => next && (shownComment.value = next))
const commentMenuOpen = computed({
  get: () => store.commentMenuFor !== null,
  set: (open: boolean) => !open && store.closeCommentMenu(),
})
const commentName = computed(() => shownComment.value?.authorName ?? '')
const commentMine = computed(() => shownComment.value?.mine === true)
/** The comment hangs under the open post. */
const commentPostId = computed(() => store.detail?.id ?? '')

function editComment() {
  const c = shownComment.value
  if (!c) return
  store.closeCommentMenu()
  store.startEditComment(c)
}
function removeComment() {
  const c = shownComment.value
  if (c) store.ask({ kind: 'deleteComment', comment: c, postId: commentPostId.value })
}
function hideComment() {
  const c = shownComment.value
  if (c) store.ask({ kind: 'hideComment', comment: c, postId: commentPostId.value })
}
function unhideComment() {
  const c = shownComment.value
  if (c) void store.unhideComment(c, commentPostId.value)
}
function reportComment() {
  const c = shownComment.value
  if (!c?.authorId) return
  store.closeCommentMenu()
  safety.start({ memberId: c.authorId, name: c.authorName, conversationId: null, commentId: c.id })
  safety.askReport()
}
function blockCommenter() {
  const c = shownComment.value
  if (!c?.authorId) return
  store.closeCommentMenu()
  safety.start({ memberId: c.authorId, name: c.authorName, conversationId: null })
  safety.askBlock()
}

const commentDeleteOpen = computed({
  get: () => store.asking?.kind === 'deleteComment',
  set: (open: boolean) => !open && store.cancelAsk(),
})
const commentHideOpen = computed({
  get: () => store.asking?.kind === 'hideComment',
  set: (open: boolean) => !open && store.cancelAsk(),
})
const commentAskedName = computed(() => askedComment.value?.authorName ?? '')
const commentDeleteText = computed(() =>
  askedComment.value?.mine
    ? copy.commentDeleteAsk.text
    : copy.commentDeleteAsk.orgaText(firstName(commentAskedName.value) || commentAskedName.value),
)

// ---------------------------------------------------------------------- voters (wave F4)

const votersOpen = computed({
  get: () => store.votersFor !== null,
  set: (open: boolean) => !open && store.closeVoters(),
})
// The sheet keeps its words through the exit motion.
const votersPost = ref<typeof store.votersFor>(null)
watch(
  () => store.votersFor,
  (next) => next && (votersPost.value = next),
)
/** The poll as it stands now (the sheet may stay open while it ends). */
const votersPoll = computed(() => (votersPost.value ? (store.find(votersPost.value.id)?.poll ?? votersPost.value.poll) : null))
const voterGroups = computed(() =>
  (votersPoll.value?.options ?? []).map((option) => ({
    option,
    voters: store.voters.find((g) => g.optionId === option.id)?.voters ?? [],
  })),
)
function endFromVoters() {
  const p = votersPost.value
  if (p) store.ask({ kind: 'endPoll', post: p })
}

// --------------------------------------------------------------------- reactors

const reactorsOpen = computed({
  get: () => store.reactorsFor !== null,
  set: (open: boolean) => !open && store.closeReactors(),
})
</script>

<template>
  <div>
    <!-- Verfassen / Bearbeiten -->
    <UiSheet
      v-model:open="composerOpen"
      :title="editing ? copy.composer.editTitle : copy.composer.title"
      :action="editing ? copy.composer.save : copy.composer.share"
      :action-disabled="!store.canSubmit"
      testid="feed.composer"
      @action="store.submit()"
    >
      <div class="flex flex-col gap-md">
        <!-- Art: Text oder Foto (wave F3). Not changeable while editing: what a post is stays. -->
        <div v-if="!editing" class="flex flex-wrap gap-sm" role="radiogroup" :aria-label="copy.composer.kindLabel" data-testid="feed.kinds">
          <UiPill
            v-for="kind in KINDS"
            :key="kind.value"
            radio
            :pressed="store.composer.kind === kind.value"
            :data-testid="`feed.kind.${kind.value}`"
            @click="pickKind(kind.value)"
          >
            <span class="inline-flex items-center gap-xs"><UiIcon :name="kind.icon" :size="15" />{{ copy.composer.kinds[kind.value] }}</span>
          </UiPill>
        </div>

        <!-- Die Fotos: up to four, made ready on her phone; the tile at the end adds more. -->
        <section v-if="photoPost && !editing" class="flex flex-col gap-sm" :aria-label="copy.composer.photos.add" data-testid="feed.composerPhotos">
          <ul class="grid grid-cols-4 gap-xs">
            <li v-for="(photo, i) in store.composer.photos" :key="photo.id" class="relative aspect-square overflow-hidden rounded-md bg-fill-strong" data-testid="feed.composerPhoto">
              <img :src="photo.preview" :alt="copy.composer.photos.preview(i + 1)" class="size-full object-cover" draggable="false" />
              <button
                type="button"
                class="absolute top-0 right-0 flex size-(--size-touch) items-start justify-end p-xs"
                :aria-label="copy.composer.photos.remove(i + 1)"
                :disabled="store.composer.busy"
                data-testid="feed.composerPhotoRemove"
                @click="store.removePhoto(photo.id)"
              >
                <span class="flex size-(--spacing-lg) items-center justify-center rounded-pill bg-ink/60 text-on-ink"><UiIcon name="close" :size="14" /></span>
              </button>
            </li>
            <li v-for="n in store.composer.preparing" :key="`preparing-${n}`" class="aspect-square" role="status" :aria-label="copy.composer.photos.preparing">
              <UiSkeleton class="size-full rounded-md" />
            </li>
            <li v-if="photoRoom > 0" class="aspect-square">
              <button
                type="button"
                class="edge flex size-full flex-col items-center justify-center gap-xxs rounded-md text-ink-muted"
                :aria-label="copy.composer.photos.addLabel(store.composer.photos.length, FEED_IMAGES_MAX)"
                :disabled="store.composer.busy"
                data-testid="feed.composerAddPhoto"
                @click="picker?.click()"
              >
                <UiIcon name="plus" :size="22" />
                <span class="figures text-meta">{{ store.composer.photos.length }} / {{ FEED_IMAGES_MAX }}</span>
              </button>
            </li>
          </ul>
          <input
            ref="picker"
            type="file"
            multiple
            :accept="PHOTO_ACCEPT"
            class="sr-only"
            tabindex="-1"
            aria-hidden="true"
            data-testid="feed.photoInput"
            @change="picked"
          />
          <p class="text-caption text-ink-muted" data-testid="feed.composerPhotoNote">{{ store.composer.busy ? copy.composer.photos.uploading : copy.composer.photos.note }}</p>
        </section>

        <!-- Buch (r10-feed-book): the book, what she shares of it and that choice's fields. -->
        <FeedBookFields v-if="bookPost && !editing" />

        <!-- Umfrage (wave F4): the question, 2–6 answers (words or a book), one answer or several, an end. -->
        <section v-if="pollPost" class="flex flex-col gap-md" data-testid="feed.composerPoll">
          <UiTextArea
            id="feed-poll-question"
            v-model="pollQuestion"
            :label="copy.composer.poll.questionLabel"
            :placeholder="copy.composer.poll.questionPlaceholder"
            :maxlength="FEED_POLL_QUESTION_MAX"
            :disabled="pollLocked || undefined"
            data-autofocus=""
            data-testid="feed.pollQuestionInput"
          />
          <p class="figures -mt-sm text-right text-footnote text-ink-faint" aria-live="off">
            {{ copy.composer.counter(poll.question.length, FEED_POLL_QUESTION_MAX) }}
          </p>

          <section class="flex flex-col gap-sm" aria-labelledby="feed-poll-options">
            <h3 id="feed-poll-options" class="eyebrow">{{ copy.composer.poll.optionsHeading }}</h3>
            <ul v-if="!editing" class="flex flex-col gap-sm">
              <li v-for="(option, i) in poll.options" :key="option.key" class="flex items-end gap-xs" data-testid="feed.pollDraftOption">
                <div v-if="option.book" class="edge flex min-h-(--size-row) min-w-0 flex-1 items-center gap-ms rounded-md px-md py-xs" data-testid="feed.pollDraftBook">
                  <UiCover size="xxs" :title="option.book.title" :authors="option.book.author ? [option.book.author] : []" decorative />
                  <span class="flex min-w-0 flex-1 flex-col">
                    <span class="truncate font-serif text-callout">{{ option.book.title }}</span>
                    <span v-if="option.book.author" class="truncate text-footnote text-ink-faint">{{ option.book.author }}</span>
                  </span>
                  <button
                    type="button"
                    class="-mr-sm flex size-(--size-touch) shrink-0 items-center justify-center text-ink-faint"
                    :aria-label="copy.composer.poll.optionLabel(i + 1) + ': ' + copy.composer.poll.removeOption(i + 1)"
                    data-testid="feed.pollDraftBookClear"
                    @click="clearBook(i)"
                  >
                    <UiIcon name="close" :size="16" />
                  </button>
                </div>
                <UiField
                  v-else
                  :id="`feed-poll-option-${i}`"
                  class="min-w-0 flex-1"
                  :model-value="option.label"
                  :label="copy.composer.poll.optionLabel(i + 1)"
                  :placeholder="copy.composer.poll.optionPlaceholder"
                  :maxlength="120"
                  autocomplete="off"
                  data-testid="feed.pollDraftInput"
                  @update:model-value="(value: string) => setPollOptionLabel(i, value)"
                />
                <button
                  v-if="!option.book"
                  type="button"
                  class="flex size-(--size-touch) shrink-0 items-center justify-center text-ink-muted"
                  :aria-label="copy.composer.poll.findBook(i + 1)"
                  data-testid="feed.pollDraftFindBook"
                  @click="searchingAt = i"
                >
                  <UiIcon name="book" :size="20" />
                </button>
                <button
                  v-if="poll.options.length > FEED_POLL_OPTIONS_MIN"
                  type="button"
                  class="flex size-(--size-touch) shrink-0 items-center justify-center text-ink-faint"
                  :aria-label="copy.composer.poll.removeOption(i + 1)"
                  data-testid="feed.pollDraftRemove"
                  @click="removePollOption(i)"
                >
                  <UiIcon name="minus" :size="20" />
                </button>
              </li>
            </ul>
            <ol v-else class="flex flex-col gap-xs" data-testid="feed.pollFixedOptions">
              <li v-for="option in store.composer.editing?.poll?.options ?? []" :key="option.id" class="text-body text-ink-muted">{{ optionText(option) }}</li>
            </ol>
            <UiButton v-if="!editing && pollRoom" tone="secondary" size="md" data-testid="feed.pollAddOption" @click="addPollOption">
              <span class="inline-flex items-center gap-xs"><UiIcon name="plus" :size="16" />{{ copy.composer.poll.addOption }}</span>
            </UiButton>
            <p v-else-if="!editing" class="text-caption text-ink-muted">{{ copy.composer.poll.full(FEED_POLL_OPTIONS_MAX) }}</p>
          </section>

          <UiRowGroup>
            <UiSwitchRow v-if="!editing" v-model="poll.multi" :label="copy.composer.poll.multi" icon="checkCircle" testid="feed.pollMulti" />
            <UiSwitchRow v-model="pollEndsOn" :label="copy.composer.poll.endsSwitch" icon="clock" testid="feed.pollEnds" />
            <template v-if="poll.endsOn">
              <UiDateRow
                v-model="poll.day"
                :label="copy.composer.poll.endsDay"
                :text="pollDayText"
                :min="today"
                :invalid="store.pollProblem === 'end'"
                testid="feed.pollEndDay"
              />
              <FeedTimeRow v-model="poll.time" :label="copy.composer.poll.endsTime" :invalid="store.pollProblem === 'end'" testid="feed.pollEndTime" />
            </template>
          </UiRowGroup>
          <p v-if="pollProblemText" class="-mt-sm text-footnote text-error" role="alert" data-testid="feed.pollProblem">{{ pollProblemText }}</p>
          <p class="text-caption text-ink-muted" data-testid="feed.pollNote">{{ pollLocked ? copy.composer.poll.editLocked : copy.composer.poll.note }}</p>
        </section>

        <UiTextArea
          v-if="!pollPost"
          id="feed-body"
          v-model="text"
          :label="bookPost ? feedBook.composer.words : photoPost ? copy.composer.captionLabel : copy.composer.label"
          :placeholder="bookPost ? feedBook.composer.wordsPlaceholder : photoPost ? copy.composer.captionPlaceholder : copy.composer.placeholder"
          :maxlength="FEED_BODY_MAX"
          :data-autofocus="(photoPost || bookPost) && !editing ? undefined : ''"
          data-testid="feed.composerText"
        />
        <p v-if="!pollPost" class="figures -mt-sm text-right text-footnote text-ink-faint" aria-live="off" data-testid="feed.composerCount">
          {{ copy.composer.counter(store.composer.text.length, FEED_BODY_MAX) }}
        </p>

        <!-- Wer sieht das? Always in view; not changeable once posted (a change would show or hide what others wrote for the other audience). -->
        <section v-if="!editing" class="flex flex-col gap-sm" aria-labelledby="feed-who">
          <h3 id="feed-who" class="eyebrow">{{ copy.composer.who }}</h3>
          <div class="flex flex-wrap gap-sm" role="radiogroup" :aria-label="copy.composer.whoLabel">
            <UiPill
              v-for="option in VISIBILITY"
              :key="option.value"
              radio
              :pressed="visibility === option.value"
              :data-testid="`feed.visibility.${option.value}`"
              @click="visibility = option.value"
            >
              <span class="inline-flex items-center gap-xs"><UiIcon :name="option.icon" :size="15" />{{ option.label }}</span>
            </UiPill>
          </div>
          <p class="text-caption text-ink-muted" data-testid="feed.composerWhy">{{ why }}</p>
        </section>
        <p v-else class="text-caption text-ink-muted" data-testid="feed.composerEditNote">
          {{ pollPost ? copy.composer.poll.editNote : bookPost ? feedBook.composer.editNote : editingPhotos ? copy.composer.editPhotoNote : copy.composer.editNote }}
        </p>

        <ErrorBanner v-if="store.composer.error" data-testid="feed.composerError">{{ store.composer.error }}</ErrorBanner>
      </div>
    </UiSheet>

    <!-- The sheets a book post opens: its book, its passage large, who joined a call. -->
    <FeedBookHost />

    <!-- The book search for a poll's answer, over the composer. -->
    <BookSearchPalette
      v-model:open="paletteOpen"
      initial=""
      :index="(searchingAt ?? 0) + 1"
      testid="feed.pollBook"
      @pick="pickBook"
      @typed="typedBook"
    />

    <!-- „⋯“ -->
    <UiSheet v-model:open="menuOpen" :title="copy.menu.title(firstName(name) || name)" testid="feed.menuSheet">
      <div v-if="shown" class="flex flex-col gap-md">
        <UiRowGroup v-if="mine && !shown.hidden">
          <UiRow v-if="!shown.poll?.closed" as="button" icon="pencil" :label="copy.menu.edit" data-testid="feed.edit" @click="edit" />
          <UiRow v-if="canEndPoll" as="button" icon="checkCircle" :label="copy.menu.endPoll" data-testid="feed.endPoll" @click="endPoll" />
          <UiRow as="button" tone="danger" icon="trash" :label="copy.menu.delete" data-testid="feed.delete" @click="remove" />
        </UiRowGroup>
        <UiRowGroup v-else-if="mine">
          <UiRow as="button" tone="danger" icon="trash" :label="copy.menu.delete" data-testid="feed.delete" @click="remove" />
        </UiRowGroup>

        <!-- Her call's group (D17, mock g15): close the door for new readers, or open it again. Never on another's post. -->
        <FeedBookChatMenu
          v-if="!shown.hidden"
          :mine="mine"
          :has-group="callNow?.book?.status === 'buddy' && callNow.book.groupId !== null"
          :open="chatOpen"
          @toggle="toggleChat"
        />

        <template v-if="isOrga">
          <section class="flex flex-col gap-sm" aria-labelledby="feed-orga">
            <h3 id="feed-orga" class="eyebrow">{{ copy.menu.orga }}</h3>
            <UiRowGroup>
              <UiRow
                v-if="canPin || shown.pinned"
                as="button"
                icon="pin"
                :label="shown.pinned ? copy.menu.unpin : copy.menu.pin"
                :value="shown.pinned ? undefined : store.pinned ? copy.menu.pinReplaces : undefined"
                data-testid="feed.pin"
                @click="pin"
              />
              <UiRow v-if="!shown.hidden" as="button" icon="eyeOff" :label="copy.menu.hide" data-testid="feed.hide" @click="hide" />
              <UiRow
                v-if="!mine"
                as="button"
                tone="danger"
                icon="trash"
                :label="copy.menu.orgaDelete"
                data-testid="feed.orgaDelete"
                @click="remove"
              />
            </UiRowGroup>
            <p class="text-caption text-ink-muted">
              {{ copy.menu.hideNote(firstName(name) || name) }}
              <template v-if="!canPin && !shown.pinned"> {{ copy.menu.pinNote }}</template>
            </p>
          </section>
        </template>

        <UiRowGroup v-if="!mine">
          <UiRow as="button" tone="danger" icon="flag" :label="copy.menu.report" data-testid="feed.report" @click="report" />
          <UiRow
            as="button"
            tone="danger"
            icon="ban"
            :label="copy.menu.block(firstName(name) || name)"
            data-testid="feed.block"
            @click="block"
          />
        </UiRowGroup>
      </div>
    </UiSheet>

    <UiConfirm
      v-model:open="deleteOpen"
      :title="copy.deleteAsk.title"
      :text="deleteText"
      :action="copy.deleteAsk.confirm"
      :busy="store.askBusy"
      :error="store.askError"
      testid="feed.deleteConfirm"
      @confirm="confirmDelete"
    />
    <UiConfirm
      v-model:open="hideOpen"
      :title="copy.hideAsk.title"
      :text="copy.hideAsk.text(firstName(askedName) || askedName)"
      :action="copy.hideAsk.confirm"
      tone="primary"
      :busy="store.askBusy"
      :error="store.askError"
      testid="feed.hideConfirm"
      @confirm="confirmHide"
    />

    <UiConfirm
      v-model:open="endOpen"
      :title="copy.endAsk.title"
      :text="copy.endAsk.text"
      :action="copy.endAsk.confirm"
      tone="primary"
      :busy="store.askBusy"
      :error="store.askError"
      testid="feed.endConfirm"
      @confirm="store.confirmEndPoll()"
    />

    <!-- Kommentar-„⋯“ -->
    <UiSheet v-model:open="commentMenuOpen" :title="copy.commentMenu.title(firstName(commentName) || commentName)" testid="feed.commentMenuSheet">
      <div v-if="shownComment" class="flex flex-col gap-md">
        <UiRowGroup v-if="commentMine || shownComment.canDelete">
          <UiRow v-if="commentMine && !shownComment.hidden" as="button" icon="pencil" :label="copy.commentMenu.edit" data-testid="feed.commentEdit" @click="editComment" />
          <UiRow as="button" tone="danger" icon="trash" :label="copy.commentMenu.delete" data-testid="feed.commentDelete" @click="removeComment" />
        </UiRowGroup>

        <template v-if="isOrga">
          <section class="flex flex-col gap-sm" aria-labelledby="feed-comment-orga">
            <h3 id="feed-comment-orga" class="eyebrow">{{ copy.commentMenu.orga }}</h3>
            <UiRowGroup>
              <UiRow v-if="!shownComment.hidden" as="button" icon="eyeOff" :label="copy.commentMenu.hide" data-testid="feed.commentHide" @click="hideComment" />
              <UiRow v-else as="button" icon="eye" :label="copy.commentMenu.unhide" data-testid="feed.commentUnhide" @click="unhideComment" />
              <UiRow
                v-if="!commentMine && !shownComment.canDelete"
                as="button"
                tone="danger"
                icon="trash"
                :label="copy.commentMenu.orgaDelete"
                data-testid="feed.commentOrgaDelete"
                @click="removeComment"
              />
            </UiRowGroup>
            <p class="text-caption text-ink-muted">{{ copy.commentMenu.hideNote(firstName(commentName) || commentName) }}</p>
          </section>
        </template>

        <UiRowGroup v-if="!commentMine">
          <UiRow as="button" tone="danger" icon="flag" :label="copy.commentMenu.report" data-testid="feed.commentReport" @click="reportComment" />
          <UiRow
            as="button"
            tone="danger"
            icon="ban"
            :label="copy.commentMenu.block(firstName(commentName) || commentName)"
            data-testid="feed.commentBlock"
            @click="blockCommenter"
          />
        </UiRowGroup>
      </div>
    </UiSheet>

    <UiConfirm
      v-model:open="commentDeleteOpen"
      :title="copy.commentDeleteAsk.title"
      :text="commentDeleteText"
      :action="copy.commentDeleteAsk.confirm"
      :busy="store.askBusy"
      :error="store.askError"
      testid="feed.commentDeleteConfirm"
      @confirm="store.confirmDeleteComment()"
    />
    <UiConfirm
      v-model:open="commentHideOpen"
      :title="copy.commentHideAsk.title"
      :text="copy.commentHideAsk.text(firstName(commentAskedName) || commentAskedName)"
      :action="copy.commentHideAsk.confirm"
      tone="primary"
      :busy="store.askBusy"
      :error="store.askError"
      testid="feed.commentHideConfirm"
      @confirm="store.confirmHideComment()"
    />

    <!-- Wer hat was gewählt? (wave F4): the creator's, with the lock note and „Umfrage beenden“. -->
    <UiSheet v-model:open="votersOpen" :title="copy.voters.title" :cancel="false" :action="copy.voters.done" testid="feed.votersSheet" @action="store.closeVoters()">
      <div class="flex flex-col gap-md" :data-status="store.votersStatus">
        <p class="text-caption text-ink-muted" data-testid="feed.votersOnly">{{ copy.voters.only }}</p>
        <div v-if="store.votersStatus === 'loading'" class="flex flex-col gap-sm" role="status" :aria-label="copy.loading">
          <UiSkeleton class="h-(--size-row) rounded-md" />
          <UiSkeleton class="h-(--size-row) rounded-md" :wave="1" />
        </div>
        <ErrorBanner v-else-if="store.votersStatus === 'error'">{{ copy.voters.loadFailed }}</ErrorBanner>
        <template v-else>
          <section v-for="group in voterGroups" :key="group.option.id" class="flex flex-col gap-xs" data-testid="feed.votersOption">
            <h3 class="flex items-baseline justify-between gap-md">
              <span class="min-w-0 font-serif text-callout break-words">{{ optionText(group.option) }}</span>
              <span class="figures shrink-0 text-meta text-ink-faint">{{ group.voters.length }}</span>
            </h3>
            <ul v-if="group.voters.length > 0" class="flex flex-col">
              <li v-for="v in group.voters" :key="v.memberId" class="flex min-h-(--size-row) items-center gap-ms" data-testid="feed.voter">
                <MemberAvatar :member-id="v.memberId" :name="v.name" :photo="v.avatarUrl" size="sm" />
                <span class="min-w-0 flex-1 truncate text-body">{{ v.name }}</span>
              </li>
            </ul>
            <p v-else class="text-caption text-ink-faint">{{ copy.voters.nobody }}</p>
          </section>
        </template>
        <p class="text-caption text-ink-muted" data-testid="feed.votersLock">{{ copy.voters.lock }}</p>
        <UiButton v-if="votersPoll && !votersPoll.closed" tone="secondary" size="md" data-testid="feed.votersEnd" @click="endFromVoters">{{ copy.voters.end }}</UiButton>
      </div>
    </UiSheet>

    <!-- Wer hat reagiert? -->
    <UiSheet v-model:open="reactorsOpen" :title="copy.reactors.title" :cancel="false" :action="copy.reactors.done" testid="feed.reactorsSheet" @action="store.closeReactors()">
      <div class="flex flex-col gap-sm" :data-status="store.reactorsStatus">
        <div v-if="store.reactorsStatus === 'loading'" class="flex flex-col gap-sm" role="status" :aria-label="copy.loading">
          <UiSkeleton class="h-(--size-row) rounded-md" />
          <UiSkeleton class="h-(--size-row) rounded-md" :wave="1" />
        </div>
        <ErrorBanner v-else-if="store.reactorsStatus === 'error'">{{ copy.reactors.loadFailed }}</ErrorBanner>
        <p v-else-if="store.reactors.length === 0" class="text-body text-ink-muted">{{ copy.reactors.empty }}</p>
        <ul v-else class="flex flex-col" data-testid="feed.reactors">
          <li v-for="r in store.reactors" :key="r.memberId" class="flex min-h-(--size-row) items-center gap-ms" data-testid="feed.reactor">
            <MemberAvatar :member-id="r.memberId" :name="r.name" :photo="r.avatarUrl" size="sm" />
            <span class="min-w-0 flex-1 truncate text-body">{{ r.name }}</span>
            <span class="text-title" aria-hidden="true">{{ r.emoji }}</span>
          </li>
        </ul>
      </div>
    </UiSheet>
  </div>
</template>
