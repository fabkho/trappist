import { defineStore } from 'pinia'
import {
  createFeed,
  cursorAfter,
  commentTotal,
  FEED_BODY_MAX,
  FEED_COMMENT_MAX,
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
  type FeedComment,
  type FeedFilter,
  type FeedPost,
  type FeedReactor,
  type FeedVisibility,
} from '~/data/feed'
import type { ReactionEmoji } from '~/data/reactions'
import { translateProfileError } from '~/data/profile'
import { useSessionStore } from '~/stores/session'
import { feed as copy } from '~/copy/feed'

export type FeedStatus = 'idle' | 'loading' | 'ready' | 'error'

const OFFLINE = translateProfileError('failed to fetch')

/** What the device remembers per member: her last choice of who sees a post, and the announcement she has seen. */
const visibilityKey = (id: string) => `trappist:feed:visibility:${id}`
const seenKey = (id: string) => `trappist:feed:pinned-seen:${id}`

/** What is asked of her before the Orga's or her own destructive step. */
export type FeedAsk =
  | { kind: 'delete'; post: FeedPost }
  | { kind: 'hide'; post: FeedPost }
  | { kind: 'deleteComment'; comment: FeedComment; postId: string }
  | { kind: 'hideComment'; comment: FeedComment; postId: string }

/** Whom she answers: the top-level comment the reply hangs under, the reply it answers (if any) and the name. */
export type ReplyTarget = { parentId: string; replyToId: string | null; name: string }

/**
 * The Feed (docs/plans/feed.md, waves F1 and F2): the stream, the pinned announcement, her reactions, the composer, the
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

  function reset() {
    seq++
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

  /** Reads page 1 and the pinned post. Quiet while there is something to show. */
  async function load() {
    const data = api()
    if (!data) {
      if (status.value !== 'ready') {
        status.value = 'error'
        error.value = OFFLINE
      }
      return
    }
    if (status.value !== 'ready') status.value = 'loading'
    const mine = ++seq
    const wanted = filter.value
    const [page, pin] = await Promise.all([data.page(wanted), data.pinned()])
    if (mine !== seq || wanted !== filter.value) return
    if (page.error !== null) {
      if (status.value !== 'ready') {
        status.value = 'error'
        error.value = page.error
      }
      return
    }
    posts.value = page.data
    hasMore.value = page.data.length >= FEED_PAGE_SIZE
    moreError.value = null
    newPosts.value = false
    if (pin.error === null) pinned.value = pin.data
    status.value = 'ready'
    error.value = null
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

  /** After a drop in the live channel or a return to the app: read again what is on screen. */
  function resync() {
    if (status.value === 'ready') void load()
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
      actionError.value = copy.reactionFailed
    }
  }

  // ------------------------------------------------------------------- composer

  /** The sheet that writes a post, or changes one's text (`editing`). Her text survives a Cancel (the chat's drafts do too). */
  const composer = reactive({
    open: false,
    editing: null as FeedPost | null,
    text: '',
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
    composer.text = post.body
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
    }
  }

  function setText(value: string) {
    composer.text = value.slice(0, FEED_BODY_MAX)
    composer.error = null
  }

  const canSubmit = computed(() => composer.text.trim().length > 0 && !composer.busy)

  /** „Teilen“ / „Speichern“. Resolves to whether it went through; the sheet closes then. */
  async function submit(): Promise<boolean> {
    const data = api()
    const body = composer.text.trim()
    if (composer.busy) return false
    if (!body) {
      composer.error = translateFeedError('feed_body_empty')
      return false
    }
    if (!data) {
      composer.error = OFFLINE
      return false
    }
    composer.busy = true
    composer.error = null
    const editing = composer.editing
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
      return true
    }
    const result = await data.create(composer.clientId, composer.visibility, body)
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
    composer.clientId = newPostId()
    return true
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
   * Reads which post is pinned, for the tab bar's dot, without the list: on every tab change and when the app comes
   * back. Quiet; a refusal changes nothing.
   */
  async function refreshPinned(memberId: string) {
    if (owner.value !== memberId) {
      reset()
      owner.value = memberId
      readSeen(memberId)
    }
    const data = api()
    if (!data) return
    const result = await data.pinned()
    if (result.error === null) pinned.value = result.data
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
