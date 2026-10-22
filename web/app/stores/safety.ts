import { defineStore } from 'pinia'
import {
  createSafety,
  REPORT_NOTE_MAX,
  REPORT_REASONS,
  REPORT_REASON_LABELS,
  type BlockedMember,
  type ReportReason,
} from '~/data/safety'
import { createFeed } from '~/data/feed'
import { translateProfileError } from '~/data/profile'
import { useFeedStore } from '~/stores/feed'
import { useInboxStore } from '~/stores/inbox'
import { useMapStore } from '~/stores/map'

/**
 * Whom the "⋯" menu is about, and where it was opened (a chat attaches its conversation to a report; a Feed post
 * its `postId` (a comment its `commentId`): then the report is about that post or comment, whose author is `memberId`).
 */
export type SafetyTarget = {
  memberId: string
  name: string
  conversationId: string | null
  postId?: string | null
  /** A Feed comment: then the report is about that comment, whose author is `memberId`. */
  commentId?: string | null
  /** One message of a group (D7): then the report is about that message, whose sender is `memberId`. */
  messageId?: string | null
}

/**
 * `menu`: the action sheet · `confirm`: "Wenn du … blockierst" · `report`: the reasons and the note ·
 * `thanks`: the thank-you and "Auch blockieren?".
 */
export type SafetyStep = 'closed' | 'menu' | 'confirm' | 'report' | 'thanks'

export type BlocksStatus = 'idle' | 'loading' | 'ready' | 'error'

/** The reasons as the report sheet lists them: the database's keys, in its order, worded in German. */
export const REASONS = REPORT_REASONS.map((key) => ({ key, label: REPORT_REASON_LABELS[key] }))
export { REPORT_NOTE_MAX }

const OFFLINE = translateProfileError('failed to fetch')

/**
 * Blocking and reporting from the "⋯" menus (#19, #20) and the list of blocked
 * members. One flow at a time (`target` + `step`), rendered by `SafetyHost`.
 *
 * - **Block is optimistic.** The member leaves the map and the inbox the moment
 *   she confirms; the host closes the sheet or leaves the chat at once. A
 *   refusal puts everything back (`hide` keeps what it took) and reopens the
 *   question with the database's sentence. Afterwards the map and the inbox are
 *   read again.
 * - **Unblock** is optimistic in the list the same way.
 * - **Report** is waited for (it can be refused: five a day) and ends in a
 *   thank-you with the offer to block, which is the block's own confirmation.
 * - **Never revealing**: nothing here asks or shows whether somebody blocked her.
 */
export const useSafetyStore = defineStore('safety', () => {
  function api() {
    const client = useBackend()
    return client ? createSafety(client) : null
  }

  // ------------------------------------------------------------ the flow

  const target = ref<SafetyTarget | null>(null)
  const step = ref<SafetyStep>('closed')
  /** The German sentence under the current step (a refused block or report). */
  const error = ref<string | null>(null)
  const busy = ref(false)

  const reason = ref<ReportReason | null>(null)
  const note = ref('')
  /** She tapped "Melden" without a reason: the sentence shows under the chips. */
  const reasonMissing = ref(false)

  /** The "⋯" was tapped. */
  function start(next: SafetyTarget) {
    target.value = next
    reason.value = null
    note.value = ''
    reasonMissing.value = false
    error.value = null
    busy.value = false
    step.value = 'menu'
  }

  /** „Melden“ in a group message's bar: straight to the reasons, with no ⋯ menu in between. */
  function startReport(next: SafetyTarget) {
    start(next)
    askReport()
  }

  /** Any way out: "Abbrechen", Esc, a tap on the dim, a drag down. */
  function cancel() {
    step.value = 'closed'
    error.value = null
  }

  function askBlock() {
    if (!target.value) return
    error.value = null
    step.value = 'confirm'
  }

  function askReport() {
    if (!target.value) return
    error.value = null
    reasonMissing.value = false
    step.value = 'report'
  }

  function pick(next: ReportReason) {
    reason.value = next
    reasonMissing.value = false
  }

  function setNote(value: string) {
    note.value = value.slice(0, REPORT_NOTE_MAX)
  }

  /** "Melden". Resolves to whether it went out; `thanks` follows. */
  async function sendReport(): Promise<boolean> {
    const t = target.value
    if (!t || busy.value) return false
    if (!reason.value) {
      reasonMissing.value = true
      return false
    }
    const data = api()
    if (!data) {
      error.value = OFFLINE
      return false
    }
    busy.value = true
    error.value = null
    const client = useBackend()
    const result = t.messageId
      ? await data.reportMessage(t.messageId, { reason: reason.value, note: note.value.trim() || null })
      : t.commentId && client
      ? await createFeed(client).reportComment(t.commentId, { reason: reason.value, note: note.value.trim() || null })
      : t.postId && client
      ? await createFeed(client).report(t.postId, { reason: reason.value, note: note.value.trim() || null })
      : await data.report(t.memberId, {
          reason: reason.value,
          note: note.value.trim() || null,
          conversationId: t.conversationId,
        })
    busy.value = false
    if (result.error !== null) {
      error.value = result.error
      return false
    }
    step.value = 'thanks'
    return true
  }

  // ------------------------------------------------------------- block

  /** Takes `memberId` off the map and out of the inbox: rows, requests and the counts behind the tab dot. */
  function takeOut(memberId: string) {
    const map = useMapStore()
    const inbox = useInboxStore()
    useFeedStore().dropAuthor(memberId)
    if (map.members.some((m) => m.id === memberId)) map.members = map.members.filter((m) => m.id !== memberId)
    // A group has no one member (`kind: 'group'`): a block inside a group is the database's (it filters the thread), not the list's.
    const gone = inbox.conversations.filter((c) => c.kind === 'direct' && c.memberId === memberId)
    if (gone.length) {
      inbox.conversations = inbox.conversations.filter((c) => !(c.kind === 'direct' && c.memberId === memberId))
      inbox.unreadTotal = Math.max(0, inbox.unreadTotal - gone.reduce((sum, c) => sum + c.unread, 0))
    }
    if (inbox.incoming.some((r) => r.memberId === memberId)) {
      inbox.incoming = inbox.incoming.filter((r) => r.memberId !== memberId)
      inbox.incomingTotal = inbox.incoming.length
    }
    if (inbox.outgoing.some((r) => r.memberId === memberId)) {
      inbox.outgoing = inbox.outgoing.filter((r) => r.memberId !== memberId)
    }
  }

  /**
   * Hides `memberId` everywhere until told otherwise. The screens read again on
   * their own (the inbox when the profile sheet closes), and a read that was
   * sent before the database knew of the block would bring her back for a
   * moment; so whatever comes in meanwhile has her taken out again. Returns
   * `settle(restore)`: stop hiding, and put it all back when `restore`.
   */
  function hide(memberId: string): (restore: boolean) => void {
    const map = useMapStore()
    const inbox = useInboxStore()
    const before = {
      members: map.members,
      conversations: inbox.conversations,
      incoming: inbox.incoming,
      outgoing: inbox.outgoing,
      unreadTotal: inbox.unreadTotal,
      incomingTotal: inbox.incomingTotal,
    }
    takeOut(memberId)
    const stop = watch([() => map.members, () => inbox.conversations, () => inbox.incoming, () => inbox.outgoing], () => takeOut(memberId))
    return (restore) => {
      stop()
      if (!restore) return
      map.members = before.members
      inbox.conversations = before.conversations
      inbox.incoming = before.incoming
      inbox.outgoing = before.outgoing
      inbox.unreadTotal = before.unreadTotal
      inbox.incomingTotal = before.incomingTotal
    }
  }

  /** The map and the inbox, read again after a block or an unblock. */
  function refresh() {
    const map = useMapStore()
    const inbox = useInboxStore()
    if (map.status === 'ready') void map.load()
    if (inbox.status === 'ready') void inbox.load()
    else void inbox.refreshSummary()
    const feed = useFeedStore()
    if (feed.status === 'ready') void feed.load()
  }

  /**
   * "Blockieren", after the question (or from the thank-you). The first part
   * runs before the first `await`: she is gone from the map and the inbox when
   * this returns its promise, and the flow is closed. Resolves to whether the
   * database agreed; if not, everything is back and the question is open again
   * with the sentence.
   */
  async function block(): Promise<boolean> {
    const t = target.value
    if (!t || busy.value) return false
    const settle = hide(t.memberId)
    error.value = null
    step.value = 'closed'
    const data = api()
    const result = data ? await data.block(t.memberId) : { error: OFFLINE }
    if (result.error !== null) {
      settle(true)
      refresh()
      target.value = t
      error.value = result.error
      step.value = 'confirm'
      return false
    }
    settle(false)
    refresh()
    return true
  }

  // ------------------------------------------------------- blocked list

  const blocks = ref<BlockedMember[]>([])
  const blocksStatus = ref<BlocksStatus>('idle')
  const blocksError = ref<string | null>(null)
  /** "Freigeben" was tapped on this member: the question shows in her row. */
  const confirmingUnblock = ref<string | null>(null)
  /** The sentence for a refused unblock, over the list. */
  const unblockError = ref<string | null>(null)

  let blocksSeq = 0
  let blocksOwner: string | null = null

  /** The list opens for `memberId`: another member than last time on this device starts from nothing. */
  async function openBlocks(memberId: string) {
    if (blocksOwner !== memberId) {
      reset()
      blocksOwner = memberId
    }
    await loadBlocks()
  }

  /** Reads the list. Quiet while there is something to show. */
  async function loadBlocks() {
    const data = api()
    if (!data) {
      blocksStatus.value = 'error'
      blocksError.value = OFFLINE
      return
    }
    if (blocksStatus.value !== 'ready') blocksStatus.value = 'loading'
    const seq = ++blocksSeq
    const result = await data.listBlocks()
    if (seq !== blocksSeq) return
    if (result.error !== null) {
      blocksError.value = result.error
      blocksStatus.value = blocks.value.length ? 'ready' : 'error'
      return
    }
    blocks.value = result.data
    blocksError.value = null
    blocksStatus.value = 'ready'
  }

  function askUnblock(memberId: string) {
    unblockError.value = null
    confirmingUnblock.value = memberId
  }

  function keepBlock() {
    confirmingUnblock.value = null
  }

  /**
   * "Freigeben", after the question: gone from the list at once, back with the sentence if refused.
   * A read still on its way was taken before this change and would put her back (#107): it is
   * dropped, when she goes and again once the database has let her go.
   */
  async function unblock(memberId: string): Promise<boolean> {
    const before = blocks.value
    confirmingUnblock.value = null
    unblockError.value = null
    blocksSeq++
    blocks.value = before.filter((b) => b.memberId !== memberId)
    const data = api()
    const result = data ? await data.unblock(memberId) : { error: OFFLINE }
    if (result.error !== null) {
      // Her row back where it was; whoever else went meanwhile stays gone.
      const now = blocks.value
      blocks.value = before.filter((b) => b.memberId === memberId || now.some((n) => n.memberId === b.memberId))
      unblockError.value = result.error
      void loadBlocks()
      return false
    }
    blocksSeq++
    blocks.value = blocks.value.filter((b) => b.memberId !== memberId)
    refresh()
    return true
  }

  function reset() {
    target.value = null
    step.value = 'closed'
    error.value = null
    busy.value = false
    blocks.value = []
    blocksStatus.value = 'idle'
    blocksError.value = null
    confirmingUnblock.value = null
    unblockError.value = null
    blocksSeq++
    blocksOwner = null
  }

  return {
    target,
    step,
    error,
    busy,
    reason,
    note,
    reasonMissing,
    blocks,
    blocksStatus,
    blocksError,
    confirmingUnblock,
    unblockError,
    start,
    startReport,
    cancel,
    askBlock,
    askReport,
    pick,
    setNote,
    sendReport,
    block,
    loadBlocks,
    askUnblock,
    keepBlock,
    unblock,
    openBlocks,
    reset,
  }
})
