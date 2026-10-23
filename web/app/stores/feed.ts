import { defineStore } from 'pinia'
import type { BuddyGroupPreview } from '~/data/feedBook'
import type { Loaded } from '~/data/result'
import {
  createFeed,
  cursorAfter,
  defaultEnd,
  draftOfPoll,
  endsAtOf,
  newPollDraft,
  newBookDraft,
  bookDraftProblem,
  pollDraftProblem,
  commentTotal,
  FEED_BODY_MAX,
  FEED_COMMENT_MAX,
  FEED_ERRORS,
  FEED_IMAGES_MAX,
  FEED_MEDIA_FRESH_MS,
  FEED_PAGE_SIZE,
  isFeedVisibility,
  mentionFor,
  newCommentId,
  newPostId,
  replyTargetFor,
  translateFeedError,
  withCommentBody,
  withoutComment,
  withReaction,
  type BookDraft,
  type BookDraftProblem,
  type FeedBookJoiner,
  type FeedComment,
  type FeedFilter,
  type FeedImage,
  type FeedKind,
  type FeedPollVoterGroup,
  type FeedPost,
  type FeedReactor,
  type PollDraft,
  type PollDraftProblem,
  type FeedVisibility,
} from '~/data/feed'
import type { ReactionEmoji } from '~/data/reactions'
import { PhotoError, preparePhoto } from '~/data/photo'
import { translateProfileError } from '~/data/profile'
import { worthSigningAgain } from '~/data/media'
import type { GifItem } from '~/data/klipy'
import { useChatStore } from '~/stores/chat'
import { useProfileStore } from '~/stores/profile'
import { useSessionStore } from '~/stores/session'
import { feed as copy } from '~/copy/feed'
import { createReadGate } from '~/utils/readGate'

export type FeedStatus = 'idle' | 'loading' | 'ready' | 'error'

const OFFLINE = translateProfileError('failed to fetch')
/** How young the last read of page 1 may be for the page's own return to the foreground to skip it (r10). */
const FEED_FRESH_MS = 30_000

/** What the device remembers per member: her last choice of who sees a post, and the announcement she has seen. */
const visibilityKey = (id: string) => `trappist:feed:visibility:${id}`
const seenKey = (id: string) => `trappist:feed:pinned-seen:${id}`

/** A photo in the composer: made ready on her phone (`preparePhoto`), shown from a local URL, uploaded once she shares. */
export type ComposerPhoto = {
  id: string
  blob: Blob
  /** An object URL of `blob`; revoked when the photo goes. */
  preview: string
  width: number
  height: number
  kind: 'image' | 'gif'
  /** Set once it is in `feed-media`: a retry after a refusal does not upload it again. */
  uploaded: FeedImage | null
}

/** What is asked of her before the Orga's or her own destructive step. */
export type FeedAsk =
  | { kind: 'delete'; post: FeedPost }
  | { kind: 'hide'; post: FeedPost }
  | { kind: 'endPoll'; post: FeedPost }
  | { kind: 'deleteComment'; comment: FeedComment; postId: string }
  | { kind: 'hideComment'; comment: FeedComment; postId: string }

/** Whom she answers: the top-level comment the reply hangs under, the reply it answers (if any) and the name. */
export type ReplyTarget = { parentId: string; replyToId: string | null; name: string }

/**
 * The Feed (docs/plans/feed.md, waves F1 to F3): the stream, the pinned announcement, her reactions, the composer, the
 * menus and the comments under the open post. A page renders what is here and forwards taps.
 *
 * - **Newest first, always.** Page 1 is read when she opens the Feed (quietly again on coming back), the next pages
 *   by keyset from the last post she has. The pinned post is read on its own and drawn above the list in both views.
 * - **The filter** („Alle“ / „Nur Freunde“) reads the stream again; the database does the filtering.
 * - **Live is a pill.** `feed.new` sets `newPosts`; nothing is inserted under her thumb. A tap reads page 1.
 * - **Reactions are optimistic** and rolled back with the sentence when the database refuses.
 * - **Delete is optimistic** too; the Orga's hide / delete / pin read the stream again where the order may change.
 * - **The tab's dot** is only for an announcement she has not seen on this device (`announcementUnseen`).
 * - **Comments** hang under the open post (`/feed/<id>`): all of it is read at once, again on `feed.comment` and after her
 *   own write. Her comment goes through the chat's composer bar (`commenter`: text, the reply or edit mode); a reply to a
 *   reply hangs under the same top-level comment and starts with „@Name“. Delete is a tombstone when replies hang below.
 * - **Photos** (wave F3): the composer takes up to four (`addPhotos`: each made ready on her phone, ≤ 1600 px, no EXIF),
 *   uploads them when she shares and then writes the post. The photos of posts are private objects: `ensureMedia` asks for
 *   signed URLs in batches and again once one is older than `FEED_MEDIA_FRESH_MS` (`mediaUrl` reads them).
 */
export const useFeedStore = defineStore('feed', () => {
  const session = useSessionStore()

  function api() {
    const client = useBackend()
    return client ? createFeed(client) : null
  }
  const me = () => session.user?.id ?? null

  /** Whose state this is: another member on this device starts from nothing. */
  const owner = ref<string | null>(null)

  const status = ref<FeedStatus>('idle')
  const error = ref<string | null>(null)
  const filter = ref<FeedFilter>('all')
  const posts = ref<FeedPost[]>([])
  const pinned = ref<FeedPost | null>(null)
  const hasMore = ref(false)
  const loadingMore = ref(false)
  const moreError = ref<string | null>(null)
  /** A post she may read arrived while she looks: the pill „Neue Beiträge“. */
  const newPosts = ref(false)
  /** The sentence of a refused action (react, delete, pin …), over the list. */
  const actionError = ref<string | null>(null)

  let seq = 0
  /**
   * Page 1 and the pinned post, one read at a time (r10): the live channel's resync, the page's own return to the
   * foreground and a tab visit at once share it; the page's return skips it while the last read is `FEED_FRESH_MS`
   * young. Keyed by the filter, so „Nur Freunde“ never gets the answer for „Alle“.
   */
  const pageGate = createReadGate(FEED_FRESH_MS)
  /** When the pinned post was last read (the tab dot's freshness, `refreshPinned`). */
  let pinnedAt = 0

  function reset() {
    seq++
    pageGate.forget()
    pinnedAt = 0
    owner.value = null
    status.value = 'idle'
    error.value = null
    filter.value = 'all'
    posts.value = []
    pinned.value = null
    hasMore.value = false
    loadingMore.value = false
    moreError.value = null
    newPosts.value = false
    actionError.value = null
    detail.value = null
    detailStatus.value = 'idle'
    detailError.value = null
    comments.value = []
    commentsStatus.value = 'idle'
    commentsError.value = null
    commentsPostId = null
    resetCommenter()
    seenPinnedId.value = null
    closeAll()
    composer.text = ''
    composer.poll = newPollDraft()
    composer.book = newBookDraft()
    clearPhotos()
    composer.kind = 'text'
    votingId.value = null
    for (const key of Object.keys(mediaUrls)) delete mediaUrls[key]
    mediaAsked.clear()
  }

  /** The Feed opens for `memberId`: read from nothing, or quietly again with what is already shown. */
  async function open(memberId: string) {
    if (owner.value !== memberId) {
      reset()
      owner.value = memberId
      readSeen(memberId)
    }
    actionError.value = null
    await load()
  }

  /** Reads page 1 and the pinned post. Quiet while there is something to show; shares a read already on its way. */
  function load(): Promise<void> {
    return pageGate.run(filter.value, readPage, { force: true })
  }

  async function readPage(): Promise<boolean> {
    const data = api()
    if (!data) {
      if (status.value !== 'ready') {
        status.value = 'error'
        error.value = OFFLINE
      }
      return false
    }
    if (status.value !== 'ready') status.value = 'loading'
    const mine = ++seq
    const wanted = filter.value
    const [page, pin] = await Promise.all([data.page(wanted), data.pinned()])
    if (mine !== seq || wanted !== filter.value) return false
    if (pin.error === null) {
      pinned.value = pin.data
      pinnedAt = Date.now()
    }
    if (page.error !== null) {
      if (status.value !== 'ready') {
        status.value = 'error'
        error.value = page.error
      }
      return false
    }
    posts.value = page.data
    hasMore.value = page.data.length >= FEED_PAGE_SIZE
    moreError.value = null
    newPosts.value = false
    status.value = 'ready'
    error.value = null
    return true
  }

  /** „Alle“ / „Nur Freunde“: the stream again, from the top. */
  async function setFilter(next: FeedFilter) {
    if (filter.value === next) return
    filter.value = next
    posts.value = []
    hasMore.value = false
    status.value = 'loading'
    await load()
  }

  /** The next page, after the last post she has. */
  async function loadMore() {
    const data = api()
    if (!data || !hasMore.value || loadingMore.value || status.value !== 'ready') return
    const cursor = cursorAfter(posts.value)
    if (!cursor) return
    loadingMore.value = true
    moreError.value = null
    const mine = seq
    const wanted = filter.value
    const page = await data.page(wanted, cursor)
    loadingMore.value = false
    if (mine !== seq || wanted !== filter.value) return
    if (page.error !== null) {
      moreError.value = copy.moreFailed
      return
    }
    const known = new Set(posts.value.map((p) => p.id))
    posts.value = [...posts.value, ...page.data.filter((p) => !known.has(p.id))]
    hasMore.value = page.data.length >= FEED_PAGE_SIZE
  }

  /** `feed.new`: somebody else posted something she may read. */
  function applyEvent(event: { postId: string; authorId: string }) {
    if (event.authorId === me()) return
    if (status.value === 'ready') newPosts.value = true
  }

  /** The pill was tapped: page 1 again. */
  async function showNew() {
    newPosts.value = false
    await load()
  }

  /**
   * After a drop in the live channel or a return to the app: read again what is on screen. The live channel's
   * resync always reads (`force`, it may have missed something); the page's own return to the foreground passes
   * `force: false` and is skipped while the last read is fresh. Both share a read on its way.
   */
  function resync({ force = true }: { force?: boolean } = {}) {
    if (status.value === 'ready') void pageGate.run(filter.value, readPage, { force })
  }

  /** Somebody she blocked: gone from the stream at once. */
  function dropAuthor(memberId: string) {
    if (posts.value.some((p) => p.authorId === memberId)) posts.value = posts.value.filter((p) => p.authorId !== memberId)
    if (pinned.value?.authorId === memberId) pinned.value = null
    if (detail.value?.authorId === memberId) detail.value = null
    dropCommentsOf(memberId)
  }

  // ------------------------------------------------------ the one post, kept in step

  /** Every place a post is held (the stream, the pinned card, the detail page) takes the same change. */
  function patch(id: string, change: (post: FeedPost) => FeedPost) {
    posts.value = posts.value.map((p) => (p.id === id ? change(p) : p))
    if (pinned.value?.id === id) pinned.value = change(pinned.value)
    if (detail.value?.id === id) detail.value = change(detail.value)
  }

  /** A post as the store holds it now (list, pinned or the open one), for what stays open over the Feed. */
  function postById(id: string | null | undefined): FeedPost | null {
    if (!id) return null
    return posts.value.find((p) => p.id === id) ?? (pinned.value?.id === id ? pinned.value : null) ?? (detail.value?.id === id ? detail.value : null)
  }

  function take(id: string) {
    posts.value = posts.value.filter((p) => p.id !== id)
    if (pinned.value?.id === id) pinned.value = null
    if (detail.value?.id === id) detail.value = null
  }

  const find = (id: string): FeedPost | null =>
    posts.value.find((p) => p.id === id) ?? (pinned.value?.id === id ? pinned.value : null) ?? (detail.value?.id === id ? detail.value : null)

  // ------------------------------------------------------------------ reactions

  /** The post whose reaction bar is open (one at a time). */
  const reactingId = ref<string | null>(null)

  function openBar(id: string) {
    reactingId.value = id
  }
  function closeBar() {
    reactingId.value = null
  }

  /** Her reaction: puts `emoji` there, or takes hers back when it is the one she has. Optimistic. */
  async function react(post: FeedPost, emoji: ReactionEmoji) {
    const id = me()
    const data = api()
    reactingId.value = null
    const current = find(post.id) ?? post
    const next = current.myReaction === emoji ? null : emoji
    const before = { myReaction: current.myReaction, reactions: current.reactions }
    patch(post.id, (p) => withReaction(p, next))
    actionError.value = null
    if (!id || !data) {
      patch(post.id, (p) => ({ ...p, ...before }))
      actionError.value = OFFLINE
      return
    }
    const result = await data.react(post.id, id, next)
    if (result.error !== null) {
      patch(post.id, (p) => ({ ...p, ...before }))
      // The policy on feed_reactions refuses every write while her own profile is hidden (`feed_may_react`):
      // name the rule instead of sending her into a retry that cannot work. Anything else — a post that
      // went away between the read and the tap, a dropped connection — keeps the sentence to try again.
      actionError.value = useProfileStore().profile?.isHidden ? FEED_ERRORS.feed_author_hidden : copy.reactionFailed
    }
  }

  // ------------------------------------------------------------------- composer

  /** The sheet that writes a post, or changes one's text (`editing`). Her text survives a Cancel (the chat's drafts do too). */
  const composer = reactive({
    open: false,
    editing: null as FeedPost | null,
    /** What she writes: words, or photos with an optional caption. */
    kind: 'text' as FeedKind,
    text: '',
    photos: [] as ComposerPhoto[],
    /** The poll she writes (kind poll), or the question and end time of the one she changes. */
    poll: newPollDraft() as PollDraft,
    /** The book post she writes (kind book): the book, its status and that status's fields. Her words are `text`. */
    book: newBookDraft() as BookDraft,
    /** How many picked files are being made ready. */
    preparing: 0,
    visibility: 'all' as FeedVisibility,
    busy: false,
    error: null as string | null,
    clientId: newPostId(),
  })

  function rememberedVisibility(): FeedVisibility {
    const id = me()
    if (!id || !import.meta.client) return 'all'
    const value = window.localStorage.getItem(visibilityKey(id))
    return isFeedVisibility(value) ? value : 'all'
  }

  function openComposer() {
    composer.editing = null
    composer.visibility = rememberedVisibility()
    composer.error = null
    composer.busy = false
    composer.open = true
  }

  function openEdit(post: FeedPost) {
    composer.editing = post
    composer.kind = post.kind
    composer.text = post.body
    if (post.poll) composer.poll = draftOfPoll(post.poll)
    composer.error = null
    composer.busy = false
    composer.open = true
  }

  function closeComposer() {
    if (composer.busy) return
    composer.open = false
    // An edit is not a draft: what she typed there is not offered for the next post.
    if (composer.editing) {
      composer.editing = null
      composer.text = ''
      composer.poll = newPollDraft()
      composer.book = newBookDraft()
      composer.kind = composer.photos.length > 0 ? 'image' : 'text'
    }
  }

  function setText(value: string) {
    composer.text = value.slice(0, FEED_BODY_MAX)
    composer.error = null
  }

  function setKind(kind: FeedKind) {
    if (composer.editing || composer.busy) return
    composer.kind = kind
    composer.error = null
  }

  /** „Endet“ on: tomorrow at 18:00 to start from; off: no end. */
  function setPollEnds(on: boolean) {
    composer.poll.endsOn = on
    if (on && !composer.poll.day) Object.assign(composer.poll, defaultEnd())
    composer.error = null
  }

  /** What is wrong with the poll she writes (null: nothing), for the hint under it and the „Teilen“ button. */
  const pollProblem = computed<PollDraftProblem | null>(() =>
    composer.kind === 'poll' ? pollDraftProblem(composer.poll, new Date(), composer.editing !== null) : null,
  )

  /** What is wrong with the book post she writes (null: nothing), for the hint under it and the „Teilen“ button. */
  const bookProblem = computed<BookDraftProblem | null>(() =>
    composer.kind === 'book' && composer.editing === null ? bookDraftProblem(composer.book) : null,
  )

  function releasePhoto(photo: ComposerPhoto) {
    if (import.meta.client) URL.revokeObjectURL(photo.preview)
  }

  function clearPhotos() {
    for (const photo of composer.photos) releasePhoto(photo)
    composer.photos = []
    composer.preparing = 0
  }

  /**
   * Photos she picked: each is made ready on her phone (`preparePhoto`: ≤ 1600 px, JPEG without EXIF, a GIF stays),
   * shown at once and kept for the share. At most `FEED_IMAGES_MAX` in all; what does not fit is left out with the
   * sentence. A file that cannot be read gives its own sentence (the chat's).
   */
  async function addPhotos(files: File[]): Promise<void> {
    if (composer.editing || composer.busy || files.length === 0) return
    composer.error = null
    const room = FEED_IMAGES_MAX - composer.photos.length - composer.preparing
    const take = files.slice(0, Math.max(room, 0))
    if (files.length > take.length) composer.error = copy.composer.photos.limit(FEED_IMAGES_MAX)
    composer.preparing += take.length
    for (const file of take) {
      try {
        const prepared = await preparePhoto(file)
        composer.photos.push({
          id: newPostId(),
          blob: prepared.blob,
          preview: URL.createObjectURL(prepared.blob),
          width: prepared.width,
          height: prepared.height,
          kind: prepared.kind,
          uploaded: null,
        })
      } catch (e) {
        composer.error = copy.photoErrors[e instanceof PhotoError ? e.reason : 'unreadable']
      } finally {
        composer.preparing -= 1
      }
    }
  }

  function removePhoto(id: string) {
    if (composer.busy) return
    const photo = composer.photos.find((p) => p.id === id)
    if (!photo) return
    releasePhoto(photo)
    composer.photos = composer.photos.filter((p) => p.id !== id)
    composer.error = null
  }

  const canSubmit = computed(() => {
    if (composer.busy) return false
    if (composer.kind === 'poll') return pollProblem.value === null
    // A book post's words are optional; the book and its status's fields are what has to be right.
    if (composer.kind === 'book') return composer.editing !== null || bookProblem.value === null
    // The words of a photo post are a caption: optional, also when she changes it.
    if (composer.kind === 'image') return composer.editing !== null || (composer.photos.length > 0 && composer.preparing === 0)
    return composer.text.trim().length > 0
  })

  /** „Teilen“ / „Speichern“. Resolves to whether it went through; the sheet closes then. */
  async function submit(): Promise<boolean> {
    const data = api()
    const body = composer.text.trim()
    if (composer.busy) return false
    const editing = composer.editing
    const photoPost = composer.kind === 'image'
    if (composer.kind === 'poll') return submitPoll()
    if (composer.kind === 'book' && !editing) return submitBook()
    const bookPost = composer.kind === 'book'
    if (!body && !bookPost && !(photoPost && (editing || composer.photos.length > 0))) {
      composer.error = translateFeedError('feed_body_empty')
      return false
    }
    if (!data) {
      composer.error = OFFLINE
      return false
    }
    composer.busy = true
    composer.error = null
    if (editing) {
      const result = await data.edit(editing.id, body)
      composer.busy = false
      if (result.error !== null) {
        composer.error = result.error
        return false
      }
      const editedAt = result.data
      patch(editing.id, (p) => ({ ...p, body, editedAt: editedAt ?? p.editedAt }))
      composer.open = false
      composer.editing = null
      composer.text = ''
      composer.kind = composer.photos.length > 0 ? 'image' : 'text'
      return true
    }
    // Her photos go up one by one, in order; one that is up stays up when a later step fails (a retry skips it).
    const images: FeedImage[] = []
    if (photoPost) {
      for (const photo of composer.photos) {
        if (!photo.uploaded) {
          const stored = await data.uploadImage(photo.blob)
          if (stored.error !== null) {
            composer.busy = false
            composer.error = stored.error
            return false
          }
          photo.uploaded = { path: stored.data, width: photo.width, height: photo.height, kind: photo.kind }
        }
        images.push(photo.uploaded)
      }
    }
    const result = await data.create(composer.clientId, composer.visibility, body, images)
    composer.busy = false
    if (result.error !== null) {
      composer.error = result.error
      return false
    }
    const id = me()
    if (id && import.meta.client) window.localStorage.setItem(visibilityKey(id), composer.visibility)
    // Hers is on top at once, in both views (the friends view holds her own posts too).
    if (!posts.value.some((p) => p.id === result.data.id)) posts.value = [result.data, ...posts.value]
    composer.open = false
    composer.text = ''
    clearPhotos()
    composer.kind = 'text'
    composer.clientId = newPostId()
    return true
  }

  /** „Teilen“ / „Speichern“ of a poll: the new poll, or the changed question and end time of hers. */
  async function submitPoll(): Promise<boolean> {
    const data = api()
    if (composer.busy || pollProblem.value !== null) return false
    if (!data) {
      composer.error = OFFLINE
      return false
    }
    composer.busy = true
    composer.error = null
    const editing = composer.editing
    if (editing?.poll) {
      const at = composer.poll.endsOn ? endsAtOf(composer.poll.day, composer.poll.time) : null
      const result = await data.editPoll(editing.id, composer.poll.question.trim(), at ? at.toISOString() : null)
      composer.busy = false
      if (result.error !== null) {
        composer.error = result.error
        return false
      }
      const changed = result.data.question !== editing.poll.question
      patch(editing.id, (p) => ({ ...p, poll: result.data, editedAt: changed ? new Date().toISOString() : p.editedAt }))
      composer.open = false
      composer.editing = null
      composer.poll = newPollDraft()
      composer.kind = composer.photos.length > 0 ? 'image' : 'text'
      return true
    }
    const result = await data.createPoll(composer.clientId, composer.visibility, composer.poll)
    composer.busy = false
    if (result.error !== null) {
      composer.error = result.error
      return false
    }
    const id = me()
    if (id && import.meta.client) window.localStorage.setItem(visibilityKey(id), composer.visibility)
    if (!posts.value.some((p) => p.id === result.data.id)) posts.value = [result.data, ...posts.value]
    composer.open = false
    composer.poll = newPollDraft()
    composer.kind = 'text'
    composer.clientId = newPostId()
    return true
  }

  /** „Teilen“ of a book post: the book (its cover kept first), the status's fields and her optional words. */
  async function submitBook(): Promise<boolean> {
    const data = api()
    if (composer.busy || bookProblem.value !== null) return false
    if (!data) {
      composer.error = OFFLINE
      return false
    }
    composer.busy = true
    composer.error = null
    const result = await data.createBook(composer.clientId, composer.visibility, composer.text.trim(), composer.book)
    composer.busy = false
    if (result.error !== null) {
      composer.error = result.error
      return false
    }
    const id = me()
    if (id && import.meta.client) window.localStorage.setItem(visibilityKey(id), composer.visibility)
    if (!posts.value.some((p) => p.id === result.data.id)) posts.value = [result.data, ...posts.value]
    composer.open = false
    composer.text = ''
    composer.book = newBookDraft()
    composer.kind = 'text'
    composer.clientId = newPostId()
    return true
  }

  // ------------------------------------------------------ the sheets of a book post

  /** The post whose book sheet is open (a tap on the cover), and the one whose passage is shown large. */
  const bookFor = ref<FeedPost | null>(null)
  const quoteFor = ref<FeedPost | null>(null)
  const openBook = (post: FeedPost) => (bookFor.value = post)
  const closeBook = () => (bookFor.value = null)
  const openQuote = (post: FeedPost) => (quoteFor.value = post)
  const closeQuote = () => (quoteFor.value = null)

  // ------------------------------------------------------------------ buddy reads

  /** The buddy read she is joining or leaving right now (the button's busy state). */
  const joiningId = ref<string | null>(null)

  /**
   * „Ich bin dabei“ and its way back: the database answers with the book as she now sees it (count and faces included),
   * which replaces it wherever the post is held.
   */
  async function setJoined(post: FeedPost, joined: boolean): Promise<boolean> {
    const data = api()
    if (joiningId.value !== null || !post.book || post.book.status !== 'buddy' || post.mine) return false
    actionError.value = null
    if (!data) {
      actionError.value = OFFLINE
      return false
    }
    joiningId.value = post.id
    const result = joined ? await data.joinBook(post.id) : await data.leaveBook(post.id)
    joiningId.value = null
    if (result.error !== null) {
      actionError.value = result.error
      void refreshPost(post.id)
      return false
    }
    patch(post.id, (p) => ({ ...p, book: result.data }))
    // The open list follows her own tap.
    if (joinersFor.value?.id === post.id) void openJoiners(joinersFor.value)
    return true
  }

  // ------------------------------------------------------- a call's group chat

  /** The chat button's answer is on its way (create, join): its busy state. */
  const chatBusyId = ref<string | null>(null)
  /** What the prompt shows (who is in), by post: read when the prompt opens. */
  const groupPreviews = ref<Record<string, BuddyGroupPreview | null>>({})

  async function loadGroupPreview(post: FeedPost): Promise<void> {
    const data = api()
    if (!data) return
    const result = await data.buddyGroupPreview(post.id)
    if (result.error === null) groupPreviews.value = { ...groupPreviews.value, [post.id]: result.data }
  }

  /**
   * The chat button's three answers. Each resolves to the conversation to open (null: nothing to open, the sentence is
   * `actionError`) and reads the post again, so the card follows what the database now says.
   */
  async function chatCall(post: FeedPost, call: (data: NonNullable<ReturnType<typeof api>>) => Promise<Loaded<string>>): Promise<string | null> {
    const data = api()
    if (chatBusyId.value !== null || !post.book) return null
    actionError.value = null
    if (!data) {
      actionError.value = OFFLINE
      return null
    }
    chatBusyId.value = post.id
    const result = await call(data)
    chatBusyId.value = null
    await refreshPost(post.id)
    if (result.error !== null) {
      actionError.value = result.error
      return null
    }
    if (joinersFor.value?.id === post.id) void openJoiners(joinersFor.value)
    return result.data
  }

  /** The author's „Gruppenchat erstellen“, after her confirm: the group is made, she is in it. Seam: G11 adds the first buddy read to it. */
  const createGroup = (post: FeedPost) => chatCall(post, (data) => data.createBuddyGroup(post.id))
  /** The call whose „Gruppenchat erstellen?“ is being confirmed (the card's and the sheet's button ask the same question). */
  const createAskFor = ref<FeedPost | null>(null)
  const askCreate = (post: FeedPost) => (createAskFor.value = post)
  const closeCreateAsk = () => (createAskFor.value = null)

  /** „Gruppenchat beitreten“ and the prompt's „Beitreten“: she is in at once. */
  const joinGroup = (post: FeedPost) => chatCall(post, (data) => data.joinBuddyGroup(post.id))

  /** „Nicht jetzt“: the row in Friends and its dot go, the button on the call stays. */
  async function dismissGroup(post: FeedPost): Promise<void> {
    const data = api()
    if (!data) return
    await data.dismissBuddyGroupInvite(post.id)
  }

  /** The author's „⋯“ on her call: close the group to new readers (D17) or open it again. */
  async function setChatOpen(post: FeedPost, open: boolean): Promise<boolean> {
    const data = api()
    if (!data || !post.mine) return false
    actionError.value = null
    const result = await data.setBookChat(post.id, open)
    if (result.error !== null) {
      actionError.value = result.error
      return false
    }
    await refreshPost(post.id)
    return true
  }

  /** The sheet „Wer liest mit?“: everyone who joined and whom she may see. */
  const joinersFor = ref<FeedPost | null>(null)
  const joiners = ref<FeedBookJoiner[]>([])
  const joinersStatus = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')

  async function openJoiners(post: FeedPost) {
    const data = api()
    joinersFor.value = post
    joinersStatus.value = 'loading'
    if (!data) {
      joinersStatus.value = 'error'
      return
    }
    const result = await data.bookJoiners(post.id)
    if (joinersFor.value?.id !== post.id) return
    if (result.error !== null) {
      joinersStatus.value = 'error'
      return
    }
    joiners.value = result.data
    joinersStatus.value = 'ready'
  }
  function closeJoiners() {
    joinersFor.value = null
  }

  // ------------------------------------------------------------------------ polls

  /** The poll she is voting on right now (the button's busy state). */
  const votingId = ref<string | null>(null)

  /**
   * Her vote on a poll (final): the database answers with the poll as she now sees it, result included, which replaces the
   * poll wherever the post is held. Nothing is shown before that: the counts are the database's.
   */
  async function vote(post: FeedPost, optionIds: string[]): Promise<boolean> {
    const data = api()
    if (votingId.value !== null || !post.poll || optionIds.length === 0) return false
    actionError.value = null
    if (!data) {
      actionError.value = OFFLINE
      return false
    }
    votingId.value = post.id
    const result = await data.vote(post.id, optionIds)
    votingId.value = null
    if (result.error !== null) {
      actionError.value = result.error
      // A poll that closed, or a vote that already counted: read what stands now.
      void refreshPost(post.id)
      return false
    }
    patch(post.id, (p) => ({ ...p, poll: result.data }))
    return true
  }

  /** One post again, quietly (after a refusal that says the poll is not as she saw it). */
  async function refreshPost(id: string) {
    const data = api()
    if (!data) return
    const result = await data.post(id)
    if (result.error === null) patch(id, () => result.data)
  }

  /** The poll's end time came while she looked: the same post, read again. */
  function pollMaybeEnded(post: FeedPost) {
    if (post.poll && !post.poll.closed) void refreshPost(post.id)
  }

  /** The creator's sheet „Wer hat was gewählt?“. */
  const votersFor = ref<FeedPost | null>(null)
  const voters = ref<FeedPollVoterGroup[]>([])
  const votersStatus = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')

  async function openVoters(post: FeedPost) {
    const data = api()
    votersFor.value = post
    voters.value = []
    votersStatus.value = 'loading'
    if (!data) {
      votersStatus.value = 'error'
      return
    }
    const result = await data.pollVoters(post.id)
    if (votersFor.value?.id !== post.id) return
    if (result.error !== null) {
      votersStatus.value = 'error'
      return
    }
    voters.value = result.data
    votersStatus.value = 'ready'
  }
  function closeVoters() {
    votersFor.value = null
  }

  /** „Umfrage beenden“, after the question: the result shows for everybody from now on. */
  async function confirmEndPoll(): Promise<boolean> {
    const q = asking.value
    const data = api()
    if (!q || q.kind !== 'endPoll' || askBusy.value) return false
    if (!data) {
      askError.value = OFFLINE
      return false
    }
    askBusy.value = true
    askError.value = null
    const result = await data.endPoll(q.post.id)
    askBusy.value = false
    if (result.error !== null) {
      askError.value = result.error
      return false
    }
    patch(q.post.id, (p) => ({ ...p, poll: result.data }))
    asking.value = null
    votersFor.value = null
    return true
  }

  // ----------------------------------------------------------------- the photos of posts

  /** Signed URLs of the photos on screen, by path; they live 15 minutes (`FEED_MEDIA_URL_SECONDS`). */
  const mediaUrls = reactive<Record<string, { url: string; at: number }>>({})
  /** Paths whose URL is on its way. */
  const mediaAsked = new Set<string>()
  let mediaQueue: string[] = []
  let mediaTimer: ReturnType<typeof setTimeout> | null = null

  /** The URL to draw a photo from, or null while it is not there yet (the card shows a skeleton). */
  function mediaUrl(path: string): string | null {
    return mediaUrls[path]?.url ?? null
  }

  /** Asks for the URLs of `paths` that are missing or going stale; the asks of one moment go out as one call. */
  function ensureMedia(paths: string[]) {
    const now = Date.now()
    for (const path of paths) {
      if (!path || mediaAsked.has(path)) continue
      const known = mediaUrls[path]
      if (known && now - known.at < FEED_MEDIA_FRESH_MS) continue
      mediaAsked.add(path)
      mediaQueue.push(path)
    }
    if (mediaQueue.length === 0 || mediaTimer !== null) return
    mediaTimer = setTimeout(() => void flushMedia(), 0)
  }

  async function flushMedia() {
    mediaTimer = null
    const batch = mediaQueue
    mediaQueue = []
    const data = api()
    if (!data || batch.length === 0) {
      for (const path of batch) mediaAsked.delete(path)
      return
    }
    const owned = owner.value
    const result = await data.mediaUrls(batch)
    for (const path of batch) mediaAsked.delete(path)
    // Another member's session started meanwhile: nothing of hers is kept.
    if (owner.value !== owned || result.error !== null) return
    const at = Date.now()
    for (const [path, url] of Object.entries(result.data)) mediaUrls[path] = { url, at }
  }

  /**
   * A photo did not load: its signed URL ran out (an old page asks for one fifteen minutes old), and it is
   * asked for again — unless the URL was made a moment ago, which means the file itself is gone
   * (`worthSigningAgain`). The card shows its skeleton until the new URL is there.
   */
  function mediaFailed(path: string) {
    if (!worthSigningAgain(mediaUrls[path]?.at, Date.now())) return
    delete mediaUrls[path]
    ensureMedia([path])
  }

  // ---------------------------------------------------------- menus and questions

  /** The post whose „⋯“ menu is open. */
  const menuFor = ref<FeedPost | null>(null)
  /** The question over a destructive step. */
  const asking = ref<FeedAsk | null>(null)
  const askBusy = ref(false)
  const askError = ref<string | null>(null)
  /** Whose reactions the sheet lists. */
  const reactorsFor = ref<FeedPost | null>(null)
  const reactors = ref<FeedReactor[]>([])
  const reactorsStatus = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')

  function openMenu(post: FeedPost) {
    reactingId.value = null
    menuFor.value = post
  }
  function closeMenu() {
    menuFor.value = null
  }

  function ask(next: FeedAsk) {
    askError.value = null
    askBusy.value = false
    menuFor.value = null
    commentMenuFor.value = null
    asking.value = next
  }
  function cancelAsk() {
    if (askBusy.value) return
    asking.value = null
    askError.value = null
  }

  /** „Löschen“, after the question: her own post, or the Orga's for any. Gone at once, back with the sentence if refused. */
  async function confirmDelete(): Promise<boolean> {
    const q = asking.value
    const data = api()
    if (!q || q.kind !== 'delete' || askBusy.value) return false
    if (!data) {
      askError.value = OFFLINE
      return false
    }
    askBusy.value = true
    askError.value = null
    const result = q.post.mine ? await data.remove(q.post.id) : await data.adminDelete(q.post.id)
    askBusy.value = false
    if (result.error !== null) {
      askError.value = result.error
      return false
    }
    take(q.post.id)
    asking.value = null
    return true
  }

  /** The Orga's „Ausblenden“, after the question: gone for her too (only the author still reads it). */
  async function confirmHide(): Promise<boolean> {
    const q = asking.value
    const data = api()
    if (!q || q.kind !== 'hide' || askBusy.value) return false
    if (!data) {
      askError.value = OFFLINE
      return false
    }
    askBusy.value = true
    askError.value = null
    const result = await data.hide(q.post.id)
    askBusy.value = false
    if (result.error !== null) {
      askError.value = result.error
      return false
    }
    take(q.post.id)
    asking.value = null
    return true
  }

  /** The Orga pins (replacing the one before) or lets go. The order may change: read again. */
  async function setPinned(post: FeedPost, on: boolean) {
    const data = api()
    menuFor.value = null
    actionError.value = null
    if (!data) {
      actionError.value = OFFLINE
      return
    }
    const result = on ? await data.pin(post.id) : await data.unpin(post.id)
    if (result.error !== null) {
      actionError.value = result.error
      return
    }
    // The one who pins has seen it.
    if (on) markSeen(post.id)
    await load()
  }

  async function openReactors(post: FeedPost) {
    const data = api()
    reactorsFor.value = post
    reactors.value = []
    reactorsStatus.value = 'loading'
    if (!data) {
      reactorsStatus.value = 'error'
      return
    }
    const result = await data.reactors(post.id)
    if (reactorsFor.value?.id !== post.id) return
    if (result.error !== null) {
      reactorsStatus.value = 'error'
      return
    }
    reactors.value = result.data
    reactorsStatus.value = 'ready'
  }
  function closeReactors() {
    reactorsFor.value = null
  }

  function closeAll() {
    composer.open = false
    composer.editing = null
    menuFor.value = null
    commentMenuFor.value = null
    asking.value = null
    reactorsFor.value = null
    votersFor.value = null
    joinersFor.value = null
    bookFor.value = null
    quoteFor.value = null
    reactingId.value = null
  }

  // ----------------------------------------------------------------- the detail page

  const detail = ref<FeedPost | null>(null)
  const detailStatus = ref<FeedStatus>('idle')
  const detailError = ref<string | null>(null)
  let detailSeq = 0

  /** `/feed/<id>`: the post. A post she may not read reads like one that is gone (`gone`). */
  async function loadDetail(id: string) {
    const data = api()
    const mine = ++detailSeq
    if (detail.value?.id !== id) {
      detail.value = find(id)
      detailStatus.value = detail.value ? 'ready' : 'loading'
    }
    if (!data) {
      if (!detail.value) {
        detailStatus.value = 'error'
        detailError.value = OFFLINE
      }
      return
    }
    const result = await data.post(id)
    if (mine !== detailSeq) return
    if (result.error !== null) {
      detail.value = null
      detailStatus.value = 'error'
      detailError.value = result.error
      return
    }
    detail.value = result.data
    detailStatus.value = 'ready'
    detailError.value = null
  }

  // ---------------------------------------------------------------------- comments

  const comments = ref<FeedComment[]>([])
  const commentsStatus = ref<FeedStatus>('idle')
  const commentsError = ref<string | null>(null)
  /** Which post `comments` belong to. */
  let commentsPostId: string | null = null
  let commentsSeq = 0

  /** Her comment bar: the text, the answer she gives (`replying`) or the comment she changes (`editing`). */
  const commenter = reactive({
    text: '',
    replying: null as ReplyTarget | null,
    editing: null as FeedComment | null,
    busy: false,
    error: null as string | null,
    clientId: newCommentId(),
  })

  function resetCommenter() {
    commenter.text = ''
    commenter.replying = null
    commenter.editing = null
    commenter.busy = false
    commenter.error = null
    commenter.clientId = newCommentId()
  }

  /** The comments under post `id`. Quiet (no skeleton) while there are some of that post to show. */
  async function loadComments(id: string) {
    const data = api()
    if (commentsPostId !== id) {
      commentsPostId = id
      comments.value = []
      commentsStatus.value = 'loading'
      commentsError.value = null
      resetCommenter()
    }
    const mine = ++commentsSeq
    if (!data) {
      if (commentsStatus.value !== 'ready') {
        commentsStatus.value = 'error'
        commentsError.value = OFFLINE
      }
      return
    }
    const result = await data.comments(id)
    if (mine !== commentsSeq || commentsPostId !== id) return
    if (result.error !== null) {
      if (commentsStatus.value !== 'ready') {
        commentsStatus.value = 'error'
        commentsError.value = copy.comments.loadFailed
      }
      return
    }
    comments.value = result.data
    commentsStatus.value = 'ready'
    commentsError.value = null
    // The post's own count follows what she reads.
    patch(id, (p) => ({ ...p, commentCount: commentTotal(result.data) }))
  }

  /** `feed.comment`: somebody wrote under a post; the open page reads its comments again. */
  function applyCommentEvent(event: { postId: string }) {
    if (commentsPostId === event.postId && commentsStatus.value === 'ready') void loadComments(event.postId)
  }

  /** She answers `target` (a comment, or a reply: then under its parent, with „@Name“ in front). */
  function startReply(target: FeedComment) {
    const parent = target.parentId ? (comments.value.find((c) => c.id === target.parentId) ?? null) : null
    const next = replyTargetFor(target, parent)
    const old = commenter.replying
    // The mention she was offered for the earlier answer goes; her own words stay.
    const mention = (who: ReplyTarget | null) => (who && who.replyToId ? mentionFor(who.name) : '')
    const text = commenter.editing ? '' : commenter.text
    const rest = mention(old) && text.startsWith(mention(old)) ? text.slice(mention(old).length) : text
    commenter.editing = null
    commenter.replying = next
    commenter.text = (mention(next) + rest).slice(0, FEED_COMMENT_MAX)
    commenter.error = null
  }

  /** The ✕ on „Antwort an …“: the mention that was offered goes with it. */
  function cancelReply() {
    const old = commenter.replying
    if (old && old.replyToId && commenter.text.trim() === mentionFor(old.name).trim()) commenter.text = ''
    commenter.replying = null
  }

  /** She changes her own comment in the same bar. */
  function startEditComment(comment: FeedComment) {
    commenter.replying = null
    commenter.editing = comment
    commenter.text = comment.body
    commenter.error = null
  }

  function cancelEditComment() {
    commenter.editing = null
    commenter.text = ''
    commenter.error = null
  }

  function setCommentText(value: string) {
    commenter.text = value.slice(0, FEED_COMMENT_MAX)
    commenter.error = null
  }

  /** Her comment is sent (or her edit saved); resolves to whether it went through. */
  async function sendComment(postId: string): Promise<boolean> {
    const data = api()
    const body = commenter.text.trim()
    if (commenter.busy || !body) return false
    if (!data) {
      commenter.error = OFFLINE
      return false
    }
    commenter.busy = true
    commenter.error = null
    const editing = commenter.editing
    if (editing) {
      const result = await data.editComment(editing.id, body)
      commenter.busy = false
      if (result.error !== null) {
        commenter.error = result.error
        return false
      }
      const at = result.data
      if (at !== null) comments.value = withCommentBody(comments.value, editing.id, body, at)
      commenter.editing = null
      commenter.text = ''
      return true
    }
    const reply = commenter.replying
    const result = await data.comment(postId, commenter.clientId, body, reply ? { parentId: reply.parentId, replyToId: reply.replyToId } : null)
    if (result.error !== null) {
      commenter.busy = false
      commenter.error = result.error
      return false
    }
    commenter.text = ''
    commenter.replying = null
    commenter.clientId = newCommentId()
    await loadComments(postId)
    commenter.busy = false
    return true
  }

  /**
   * A GIF from the picker as a comment (alone: the words in the bar stay for the next one) or as a reply, under the same
   * rules as her words. `q` is what she searched, for KLIPY's share count. Resolves to whether it went through.
   */
  async function sendGifComment(postId: string, gif: GifItem, q = ''): Promise<boolean> {
    const data = api()
    if (commenter.busy || commenter.editing) return false
    if (!data) {
      commenter.error = OFFLINE
      return false
    }
    commenter.busy = true
    commenter.error = null
    const reply = commenter.replying
    const result = await data.comment(
      postId,
      commenter.clientId,
      '',
      reply ? { parentId: reply.parentId, replyToId: reply.replyToId } : null,
      { url: gif.url, width: gif.sentWidth, height: gif.sentHeight },
    )
    if (result.error !== null) {
      commenter.busy = false
      commenter.error = result.error
      return false
    }
    commenter.replying = null
    commenter.clientId = newCommentId()
    useChatStore().shareGif(gif, q)
    await loadComments(postId)
    commenter.busy = false
    return true
  }

  /** „Löschen“ on a comment, after the question: hers, any under her post, or the Orga's. Gone (or a tombstone) at once. */
  async function confirmDeleteComment(): Promise<boolean> {
    const q = asking.value
    const data = api()
    if (!q || q.kind !== 'deleteComment' || askBusy.value) return false
    if (!data) {
      askError.value = OFFLINE
      return false
    }
    askBusy.value = true
    askError.value = null
    const result = q.comment.mine || q.comment.canDelete ? await data.removeComment(q.comment.id) : await data.adminDeleteComment(q.comment.id)
    askBusy.value = false
    if (result.error !== null) {
      askError.value = result.error
      return false
    }
    comments.value = withoutComment(comments.value, q.comment.id)
    patch(q.postId, (p) => ({ ...p, commentCount: commentTotal(comments.value) }))
    if (commenter.editing?.id === q.comment.id) cancelEditComment()
    asking.value = null
    return true
  }

  /** The Orga's „Ausblenden“ on a comment, after the question: only its author still reads it. */
  async function confirmHideComment(): Promise<boolean> {
    const q = asking.value
    const data = api()
    if (!q || q.kind !== 'hideComment' || askBusy.value) return false
    if (!data) {
      askError.value = OFFLINE
      return false
    }
    askBusy.value = true
    askError.value = null
    const result = await data.hideComment(q.comment.id)
    askBusy.value = false
    if (result.error !== null) {
      askError.value = result.error
      return false
    }
    asking.value = null
    await loadComments(q.postId)
    return true
  }

  /** The Orga shows a hidden comment again. */
  async function unhideComment(comment: FeedComment, postId: string) {
    const data = api()
    commentMenuFor.value = null
    actionError.value = null
    if (!data) {
      actionError.value = OFFLINE
      return
    }
    const result = await data.unhideComment(comment.id)
    if (result.error !== null) {
      actionError.value = result.error
      return
    }
    await loadComments(postId)
  }

  /** The comment whose „⋯“ menu is open. */
  const commentMenuFor = ref<FeedComment | null>(null)
  function openCommentMenu(comment: FeedComment) {
    reactingId.value = null
    commentMenuFor.value = comment
  }
  function closeCommentMenu() {
    commentMenuFor.value = null
  }

  /** Somebody she blocked: her comments are gone at once. */
  function dropCommentsOf(memberId: string) {
    const keep = (c: FeedComment) => c.authorId !== memberId
    comments.value = comments.value.filter(keep).map((c) => ({ ...c, replies: c.replies.filter(keep) }))
  }

  // ----------------------------------------------------------- the announcement's dot

  /** The announcement she has seen on this device (the pinned post's id). */
  const seenPinnedId = ref<string | null>(null)

  function readSeen(memberId: string) {
    seenPinnedId.value = import.meta.client ? window.localStorage.getItem(seenKey(memberId)) : null
  }

  function markSeen(id: string) {
    seenPinnedId.value = id
    const who = me()
    if (who && import.meta.client) window.localStorage.setItem(seenKey(who), id)
  }

  /** The tab's dot: a pinned announcement she has not seen yet, on this device. */
  const announcementUnseen = computed(() => pinned.value != null && pinned.value.id !== seenPinnedId.value)

  /** The Feed is on screen with its pinned card: she has seen it. */
  function markPinnedSeen() {
    if (pinned.value) markSeen(pinned.value.id)
  }

  /**
   * Reads which post is pinned, for the tab bar's dot, without the list: on tab changes and when the app comes
   * back. `ifOlderThan` (ms): only when the last read (this one or the Feed's) is older — tab changes, at most once
   * a minute (r10: `feed_pinned` builds the whole post). Quiet; a refusal changes nothing.
   */
  async function refreshPinned(memberId: string, { ifOlderThan = 0 }: { ifOlderThan?: number } = {}) {
    if (owner.value !== memberId) {
      reset()
      owner.value = memberId
      readSeen(memberId)
    }
    if (ifOlderThan > 0 && Date.now() - pinnedAt < ifOlderThan) return
    const data = api()
    if (!data) return
    const result = await data.pinned()
    if (result.error === null) {
      pinned.value = result.data
      pinnedAt = Date.now()
    }
  }

  return {
    status,
    error,
    filter,
    posts,
    pinned,
    hasMore,
    loadingMore,
    moreError,
    newPosts,
    actionError,
    reactingId,
    composer,
    canSubmit,
    setKind,
    setPollEnds,
    pollProblem,
    bookProblem,
    joiningId,
    setJoined,
    chatBusyId,
    postById,
    createAskFor,
    askCreate,
    closeCreateAsk,
    groupPreviews,
    loadGroupPreview,
    createGroup,
    joinGroup,
    dismissGroup,
    setChatOpen,
    joinersFor,
    joiners,
    joinersStatus,
    openJoiners,
    closeJoiners,
    bookFor,
    quoteFor,
    openBook,
    closeBook,
    openQuote,
    closeQuote,
    votingId,
    vote,
    pollMaybeEnded,
    votersFor,
    voters,
    votersStatus,
    openVoters,
    closeVoters,
    confirmEndPoll,
    addPhotos,
    removePhoto,
    mediaUrl,
    ensureMedia,
    mediaFailed,
    menuFor,
    asking,
    askBusy,
    askError,
    reactorsFor,
    reactors,
    reactorsStatus,
    detail,
    detailStatus,
    detailError,
    comments,
    commentsStatus,
    commentsError,
    commenter,
    commentMenuFor,
    announcementUnseen,
    open,
    load,
    setFilter,
    loadMore,
    applyEvent,
    showNew,
    resync,
    find,
    dropAuthor,
    openBar,
    closeBar,
    react,
    openComposer,
    openEdit,
    closeComposer,
    setText,
    submit,
    openMenu,
    closeMenu,
    ask,
    cancelAsk,
    confirmDelete,
    confirmHide,
    setPinned,
    openReactors,
    closeReactors,
    loadDetail,
    loadComments,
    applyCommentEvent,
    startReply,
    cancelReply,
    startEditComment,
    cancelEditComment,
    setCommentText,
    sendComment,
    sendGifComment,
    confirmDeleteComment,
    confirmHideComment,
    unhideComment,
    openCommentMenu,
    closeCommentMenu,
    markPinnedSeen,
    refreshPinned,
    reset,
  }
})
