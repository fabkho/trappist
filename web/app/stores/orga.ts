import { defineStore } from 'pinia'
import {
  createAdmin,
  LOG_PAGE,
  type AdminMember,
  type AdminMemberRow,
  type AdminReport,
  type AdminReportDetail,
  type AdminWeekend,
  type Attendee,
  type GroupStats,
  type LogEntry,
  type MailStatus,
  type MemberFilter,
  type MyRole,
  type Overview,
} from '~/data/admin'
import { createChat } from '~/data/chat'
import { createFeed } from '~/data/feed'
import { createInbox } from '~/data/inbox'
import type { Loaded } from '~/data/result'
import { useProfileStore } from '~/stores/profile'
import { useSessionStore } from '~/stores/session'

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error'

/**
 * The member list's views: the database's filters (the four segments, and the two connection pills `alone` and `single`), and "Neu diese Woche" (complete profiles,
 * joined in the last seven days — the figure on the Übersicht and the list behind it agree).
 */
export type MemberView = MemberFilter | 'neu'

/** The views as the address bar says them (`/orga/mitglieder?ansicht=gesperrt`), so a back tap keeps the choice. */
export const MEMBER_VIEW_PARAMS: Record<MemberView, string> = {
  all: 'alle',
  incomplete: 'unvollstaendig',
  admin: 'orga',
  banned: 'gesperrt',
  alone: 'ohne-verbindung',
  single: 'eine-verbindung',
  neu: 'neu',
}

export function memberViewFromParam(value: unknown): MemberView {
  const found = (Object.keys(MEMBER_VIEW_PARAMS) as MemberView[]).find((k) => MEMBER_VIEW_PARAMS[k] === value)
  return found ?? 'all'
}

/** The Mitglieder link for a view. */
export const membersPath = (view: MemberView) =>
  view === 'all' ? '/orga/mitglieder' : `/orga/mitglieder?ansicht=${MEMBER_VIEW_PARAMS[view]}`

/** Whom the ban question is about. The address is read from her account when the caller does not have it. */
export type BanTarget = { memberId: string; name: string; email: string | null }

const WEEK_MS = 7 * 24 * 60 * 60 * 1000

/**
 * "Neu diese Woche" is a view of "Mitglieder": complete profiles, exactly like the figure beside
 * it (`admin_overview`'s members_new_this_week). Someone still in the wizard belongs to "Profil
 * unvollständig", not here, so the figure, the names under it and the list behind it can never
 * disagree (issue #48).
 */
const joinedThisWeek = (m: AdminMemberRow, since: number) =>
  m.completed && new Date(m.joinedAt).getTime() >= since

/**
 * The Orga tab's core (spec 4.6; #23 entry, #25, #26): the role behind the 4th
 * tab, the Übersicht, Mitglieder, Meldungen, the ban and the Protokoll. Every
 * rule is the database's (`createAdmin`): this only loads, keeps what the
 * screens show and sends what an organizer does.
 *
 * - **Role.** `ensureRole()` reads `my_role()` once per signed-in member (the
 *   route middleware calls it next to the profile); a different member on this
 *   device, or nobody, empties the whole store. A failed read is no admin: the
 *   tab stays hidden and `/orga` closed until the next navigation reads again.
 * - **The dot.** `reportsOpen` comes from the overview; the tab bar calls
 *   `refreshDot({ ifOlderThan })` on tab changes: at most once a minute (r10).
 * - **Optimistic** only where nothing is lost on a refusal: marking a report
 *   done shows her name and the time at once and goes back with the sentence
 *   if the database refuses. A ban is waited for (it signs a member out).
 */
export const useOrgaStore = defineStore('orga', () => {
  const session = useSessionStore()

  function api() {
    const client = useBackend()
    return client ? createAdmin(client) : null
  }

  // ---------------------------------------------------------------- role

  const role = ref<MyRole | null>(null)
  const roleOwner = ref<string | null>(null)
  const roleStatus = ref<LoadStatus>('idle')
  const mine = computed(() => roleOwner.value !== null && roleOwner.value === session.user?.id)
  const isAdmin = computed(() => mine.value && role.value?.isAdmin === true)
  const isHost = computed(() => mine.value && role.value?.isHost === true)

  let roleLoad: Promise<void> | null = null

  /** Reads the role once per member; the middleware awaits it before `/orga/**` and `/`. */
  async function ensureRole(): Promise<void> {
    const uid = session.user?.id ?? null
    if (!uid) return reset()
    if (roleOwner.value !== uid) reset()
    if (roleStatus.value === 'ready') return
    if (roleLoad) return roleLoad
    const admin = api()
    if (!admin) return
    roleStatus.value = 'loading'
    roleLoad = admin
      .myRole()
      .then((result) => {
        if (session.user?.id !== uid) return
        if (result.error !== null) {
          roleStatus.value = 'error'
          return
        }
        role.value = result.data
        roleOwner.value = uid
        roleStatus.value = 'ready'
      })
      .finally(() => (roleLoad = null))
    return roleLoad
  }

  // Signing out, or somebody else signing in on this phone: nothing of hers stays.
  watch(
    () => session.user?.id ?? null,
    (id, before) => {
      if (id !== before) reset()
    },
  )

  /** The name a resolved report is stamped with: hers, or her address without a profile. */
  const myName = computed(() => useProfileStore().profile?.name ?? session.user?.email ?? '')

  // ------------------------------------------------------------ overview

  const overview = ref<Overview | null>(null)
  const overviewStatus = ref<LoadStatus>('idle')
  const overviewError = ref<string | null>(null)
  /** Faces for the Mitglieder tile: complete, joined in the last seven days, newest first. */
  const newMembers = ref<AdminMemberRow[]>([])
  /** When the newest open report came in. */
  const newestReportAt = ref<string | null>(null)
  const nextAttendees = ref<Attendee[]>([])
  const lastLog = ref<LogEntry | null>(null)
  /** Trouble with the sign-in mail today (null while unknown, or when the database does not know the call yet). */
  const mailStatus = ref<MailStatus | null>(null)
  /** The numbers about groups and buddy reads (`admin_group_stats`); null until read, or when it failed. */
  const groupStats = ref<GroupStats | null>(null)

  const reportsOpen = computed(() => (isAdmin.value ? (overview.value?.reportsOpen ?? 0) : 0))

  async function loadOverview(): Promise<void> {
    const admin = api()
    if (!admin) return
    writeError.value = null
    overviewStatus.value = overview.value ? 'ready' : 'loading'
    const [head, all, open, log, mail, stats] = await Promise.all([
      admin.overview(),
      admin.members({ filter: 'all' }),
      admin.reports(),
      admin.logEntries({ limit: 1 }),
      admin.mailStatus(),
      admin.groupStats(),
    ])
    if (head.error !== null) {
      overviewError.value = head.error
      overviewStatus.value = overview.value ? 'ready' : 'error'
      return
    }
    overview.value = head.data
    overviewAt = Date.now()
    overviewError.value = null
    overviewStatus.value = 'ready'
    const since = Date.now() - WEEK_MS
    newMembers.value = (all.data ?? [])
      .filter((m) => joinedThisWeek(m, since))
      .sort((a, b) => b.joinedAt.localeCompare(a.joinedAt))
    newestReportAt.value = open.data?.[0]?.createdAt ?? null
    lastLog.value = log.data?.[0] ?? null
    mailStatus.value = mail.data ?? null
    groupStats.value = stats.data ?? groupStats.value
    const next = head.data.nextWeekend
    const attendees = next ? await admin.weekendAttendees(next.id) : null
    nextAttendees.value = attendees?.data ?? []
  }

  /** When the overview was last read (the dot's freshness). */
  let overviewAt = 0

  /**
   * The tab's dot: the open reports. `ifOlderThan` (ms): only when the last read is older — the tab bar's
   * tab changes; what the Orga does itself reads always.
   */
  async function refreshDot({ ifOlderThan = 0 }: { ifOlderThan?: number } = {}): Promise<void> {
    if (!isAdmin.value) return
    if (ifOlderThan > 0 && Date.now() - overviewAt < ifOlderThan) return
    const result = await api()?.overview()
    if (result && result.error === null) {
      overview.value = result.data
      overviewAt = Date.now()
    }
  }

  // ------------------------------------------------------------- members

  const view = ref<MemberView>('all')
  const search = ref('')
  const members = ref<AdminMemberRow[]>([])
  const membersStatus = ref<LoadStatus>('idle')
  const membersError = ref<string | null>(null)
  let membersSeq = 0

  async function loadMembers(): Promise<void> {
    const admin = api()
    if (!admin) return
    const seq = ++membersSeq
    const current = view.value
    membersStatus.value = 'loading'
    const result = await admin.members({
      search: search.value.trim() || null,
      filter: current === 'neu' ? 'all' : current,
    })
    if (seq !== membersSeq) return
    if (result.error !== null) {
      membersError.value = result.error
      membersStatus.value = 'error'
      return
    }
    const since = Date.now() - WEEK_MS
    members.value =
      current === 'neu' ? result.data.filter((m) => joinedThisWeek(m, since)) : result.data
    membersError.value = null
    membersStatus.value = 'ready'
  }

  const member = ref<AdminMember | null>(null)
  const memberStatus = ref<LoadStatus>('idle')
  const memberError = ref<string | null>(null)

  async function loadMember(id: string): Promise<void> {
    const admin = api()
    if (!admin) return
    if (member.value?.id !== id) {
      member.value = null
      writeError.value = null
      unbanError.value = null
      memberWeekendError.value = null
    }
    memberStatus.value = member.value ? 'ready' : 'loading'
    const result = await admin.member(id)
    if (result.error !== null) {
      memberError.value = result.error
      memberStatus.value = member.value ? 'ready' : 'error'
      return
    }
    member.value = result.data
    memberError.value = null
    memberStatus.value = 'ready'
  }

  // -------------------------------------------------------------- the ban

  const banTarget = ref<BanTarget | null>(null)
  const banReason = ref('')
  const banError = ref<string | null>(null)
  const banBusy = ref(false)
  /** "Sperre aufheben" in flight, and its refusal. */
  const unbanBusy = ref(false)
  const unbanError = ref<string | null>(null)

  /** "… sperren": opens the question. */
  function startBan(target: BanTarget) {
    banTarget.value = { ...target }
    banReason.value = ''
    banError.value = null
    banBusy.value = false
    if (!target.email) {
      void api()
        ?.member(target.memberId)
        .then((result) => {
          if (result.data && banTarget.value?.memberId === target.memberId) banTarget.value.email = result.data.email
        })
    }
  }

  function cancelBan() {
    if (banBusy.value) return
    banTarget.value = null
    banError.value = null
  }

  /** "Sperren" in the question: waited for; a refusal stays in the sheet in German. */
  async function confirmBan(): Promise<boolean> {
    const target = banTarget.value
    const admin = api()
    if (!target || !admin || banBusy.value) return false
    banBusy.value = true
    banError.value = null
    const { error } = await admin.ban(target.memberId, banReason.value.trim() || null)
    banBusy.value = false
    if (error) {
      banError.value = error
      return false
    }
    banTarget.value = null
    await afterMemberChange(target.memberId)
    return true
  }

  async function unban(memberId: string): Promise<boolean> {
    const admin = api()
    if (!admin || unbanBusy.value) return false
    unbanBusy.value = true
    unbanError.value = null
    const { error } = await admin.unban(memberId)
    unbanBusy.value = false
    if (error) {
      unbanError.value = error
      return false
    }
    await afterMemberChange(memberId)
    return true
  }

  /** What a ban, an unban or a weekend change changes on the screens that may be open. */
  async function afterMemberChange(memberId: string) {
    const reloads: Promise<unknown>[] = [refreshDot()]
    if (member.value?.id === memberId) reloads.push(loadMember(memberId))
    if (report.value?.reported.id === memberId) reloads.push(loadReport(report.value.id))
    await Promise.all(reloads)
  }

  // ------------------------------------------------ her weekends (#Orga)

  /** The weekends the Orga can add a member to: the active ones, as `admin_weekends()` orders them. */
  const weekendOptions = ref<AdminWeekend[]>([])
  const weekendOptionsStatus = ref<LoadStatus>('idle')
  /** The weekend being added or removed right now, so its row can say so. */
  const memberWeekendBusy = ref<string | null>(null)
  const memberWeekendError = ref<string | null>(null)

  async function loadWeekendOptions(): Promise<void> {
    const admin = api()
    if (!admin) return
    weekendOptionsStatus.value = 'loading'
    const result = await admin.weekends()
    if (result.error !== null) {
      memberWeekendError.value = result.error
      weekendOptionsStatus.value = 'error'
      return
    }
    weekendOptions.value = result.data.filter((w) => w.isActive)
    weekendOptionsStatus.value = 'ready'
  }

  /**
   * Orga → Mitglied: links her to a weekend, or unlinks her (logged in the
   * Protokoll). Waited for, then her page is read again; a refusal stays in
   * `memberWeekendError` under the list.
   */
  async function changeMemberWeekend(memberId: string, weekendId: string, add: boolean): Promise<boolean> {
    const admin = api()
    if (!admin || memberWeekendBusy.value) return false
    memberWeekendBusy.value = weekendId
    memberWeekendError.value = null
    try {
      const { error } = add
        ? await admin.addMemberWeekend(memberId, weekendId)
        : await admin.removeMemberWeekend(memberId, weekendId)
      if (error) {
        memberWeekendError.value = error
        return false
      }
      await afterMemberChange(memberId)
      return true
    } finally {
      memberWeekendBusy.value = null
    }
  }

  // --------------------------------------------------- the host writes

  const writeBusy = ref<string | null>(null)
  const writeError = ref<string | null>(null)

  /**
   * "Gratulieren", "Nachricht schreiben": the conversation she already has with
   * this member, else the host opens one (`hostOpen`, the host only). Resolves to its id.
   */
  async function conversationFor(memberId: string): Promise<string | null> {
    const client = useBackend()
    if (!client || writeBusy.value) return null
    writeBusy.value = memberId
    writeError.value = null
    try {
      const existing = await createInbox(client).conversationWith(memberId)
      if (existing.data) return existing.data
      const opened: Loaded<string> = await createChat(client).hostOpen(memberId)
      if (opened.error !== null) {
        writeError.value = opened.error
        return null
      }
      return opened.data
    } finally {
      writeBusy.value = null
    }
  }

  // ------------------------------------------------------------- reports

  const reports = ref<AdminReport[]>([])
  const reportsStatus = ref<LoadStatus>('idle')
  const reportsError = ref<string | null>(null)

  async function loadReports(): Promise<void> {
    const admin = api()
    if (!admin) return
    reportsStatus.value = reports.value.length ? 'ready' : 'loading'
    const result = await admin.reports({ includeResolved: true })
    if (result.error !== null) {
      reportsError.value = result.error
      reportsStatus.value = reports.value.length ? 'ready' : 'error'
      return
    }
    reports.value = result.data
    reportsError.value = null
    reportsStatus.value = 'ready'
  }

  const report = ref<AdminReportDetail | null>(null)
  const reportStatus = ref<LoadStatus>('idle')
  const reportError = ref<string | null>(null)
  const resolveError = ref<string | null>(null)
  const resolveBusy = ref(false)

  async function loadReport(id: string): Promise<void> {
    const admin = api()
    if (!admin) return
    if (report.value?.id !== id) {
      report.value = null
      resolveError.value = null
      writeError.value = null
      postError.value = null
    }
    reportStatus.value = report.value ? 'ready' : 'loading'
    const result = await admin.report(id)
    if (result.error !== null) {
      reportError.value = result.error
      reportStatus.value = report.value ? 'ready' : 'error'
      return
    }
    report.value = result.data
    reportError.value = null
    reportStatus.value = 'ready'
  }

  /** "Erledigt": her name and now at once; back with the sentence when refused. */
  async function resolveReport(): Promise<boolean> {
    const current = report.value
    const admin = api()
    if (!current || !admin || current.resolvedAt || resolveBusy.value) return false
    const before = { resolvedAt: current.resolvedAt, resolvedByName: current.resolvedByName, resolvedBy: current.resolvedBy }
    current.resolvedAt = new Date().toISOString()
    current.resolvedByName = myName.value
    current.resolvedBy = session.user?.id ?? null
    resolveBusy.value = true
    resolveError.value = null
    const { error } = await admin.resolveReport(current.id)
    resolveBusy.value = false
    if (error) {
      Object.assign(current, before)
      resolveError.value = error
      return false
    }
    await Promise.all([loadReport(current.id), refreshDot()])
    return true
  }

  // The post or comment a report is about: hidden, shown again or deleted from the report (Feed, waves F1 and F2). All logged.
  const postBusy = ref(false)
  const postError = ref<string | null>(null)

  async function actOnPost(
    act: (feed: ReturnType<typeof createFeed>, id: string, comment: boolean) => Promise<{ error: string | null }>,
  ): Promise<boolean> {
    const current = report.value
    const client = useBackend()
    const itemId = current?.post?.id ?? current?.comment?.id
    if (!current || !client || !itemId || postBusy.value) return false
    postBusy.value = true
    postError.value = null
    const { error } = await act(createFeed(client), itemId, current.comment != null)
    postBusy.value = false
    if (error) {
      postError.value = error
      return false
    }
    await loadReport(current.id)
    return true
  }
  // A group message (G8, D7): hidden or shown again from the report, logged. The Orga never opens the group.
  async function actOnMessage(act: (admin: ReturnType<typeof createAdmin>, id: string) => Promise<{ error: string | null }>): Promise<boolean> {
    const current = report.value
    const admin = api()
    const messageId = current?.message?.id
    if (!current || !admin || !messageId || postBusy.value) return false
    postBusy.value = true
    postError.value = null
    const { error } = await act(admin, messageId)
    postBusy.value = false
    if (error) {
      postError.value = error
      return false
    }
    await loadReport(current.id)
    return true
  }
  const hideReportedMessage = () => actOnMessage((admin, id) => admin.hideMessage(id))
  const unhideReportedMessage = () => actOnMessage((admin, id) => admin.unhideMessage(id))
  const hideReportedPost = () => actOnPost((feed, id, comment) => (comment ? feed.hideComment(id) : feed.hide(id)))
  const unhideReportedPost = () => actOnPost((feed, id, comment) => (comment ? feed.unhideComment(id) : feed.unhide(id)))
  const deleteReportedPost = () => actOnPost((feed, id, comment) => (comment ? feed.adminDeleteComment(id) : feed.adminDelete(id)))

  // ------------------------------------------------------------ Protokoll

  const log = ref<LogEntry[]>([])
  const logStatus = ref<LoadStatus>('idle')
  const logError = ref<string | null>(null)
  const logHasMore = ref(false)
  const logMoreStatus = ref<LoadStatus>('idle')

  async function loadLog(): Promise<void> {
    const admin = api()
    if (!admin) return
    logStatus.value = log.value.length ? 'ready' : 'loading'
    const result = await admin.logEntries({ limit: LOG_PAGE })
    if (result.error !== null) {
      logError.value = result.error
      logStatus.value = log.value.length ? 'ready' : 'error'
      return
    }
    log.value = result.data
    logHasMore.value = result.data.length === LOG_PAGE
    logError.value = null
    logStatus.value = 'ready'
  }

  /** "Ältere laden": the page before the oldest line on screen. */
  async function loadMoreLog(): Promise<void> {
    const admin = api()
    const oldest = log.value.at(-1)
    if (!admin || !oldest || logMoreStatus.value === 'loading') return
    logMoreStatus.value = 'loading'
    const result = await admin.logEntries({ limit: LOG_PAGE, before: oldest.at })
    if (result.error !== null) {
      logMoreStatus.value = 'error'
      return
    }
    const seen = new Set(log.value.map((l) => l.id))
    log.value = [...log.value, ...result.data.filter((l) => !seen.has(l.id))]
    logHasMore.value = result.data.length === LOG_PAGE
    logMoreStatus.value = 'idle'
  }

  // ---------------------------------------------------------------- reset

  function reset() {
    role.value = null
    roleOwner.value = null
    roleStatus.value = 'idle'
    overview.value = null
    groupStats.value = null
    overviewAt = 0
    overviewStatus.value = 'idle'
    overviewError.value = null
    newMembers.value = []
    newestReportAt.value = null
    nextAttendees.value = []
    lastLog.value = null
    mailStatus.value = null
    view.value = 'all'
    search.value = ''
    members.value = []
    membersStatus.value = 'idle'
    member.value = null
    memberStatus.value = 'idle'
    weekendOptions.value = []
    weekendOptionsStatus.value = 'idle'
    memberWeekendBusy.value = null
    memberWeekendError.value = null
    banTarget.value = null
    reports.value = []
    reportsStatus.value = 'idle'
    report.value = null
    reportStatus.value = 'idle'
    postBusy.value = false
    postError.value = null
    log.value = []
    logStatus.value = 'idle'
    logHasMore.value = false
  }

  return {
    role,
    roleStatus,
    isAdmin,
    isHost,
    ensureRole,
    myName,
    overview,
    groupStats,
    overviewStatus,
    overviewError,
    newMembers,
    newestReportAt,
    nextAttendees,
    lastLog,
    mailStatus,
    reportsOpen,
    loadOverview,
    refreshDot,
    view,
    search,
    members,
    membersStatus,
    membersError,
    loadMembers,
    member,
    memberStatus,
    memberError,
    loadMember,
    weekendOptions,
    weekendOptionsStatus,
    memberWeekendBusy,
    memberWeekendError,
    loadWeekendOptions,
    changeMemberWeekend,
    banTarget,
    banReason,
    banError,
    banBusy,
    startBan,
    cancelBan,
    confirmBan,
    unban,
    unbanBusy,
    unbanError,
    writeBusy,
    writeError,
    conversationFor,
    reports,
    reportsStatus,
    reportsError,
    loadReports,
    report,
    reportStatus,
    reportError,
    resolveError,
    resolveBusy,
    loadReport,
    resolveReport,
    postBusy,
    postError,
    hideReportedPost,
    unhideReportedPost,
    deleteReportedPost,
    hideReportedMessage,
    unhideReportedMessage,
    log,
    logStatus,
    logError,
    logHasMore,
    logMoreStatus,
    loadLog,
    loadMoreLog,
    reset,
  }
})
