import { defineStore } from 'pinia'
import {
  createAdmin,
  type AdminWeekend,
  type Attendee,
  type Birthday,
  type Invite,
  type InviteDetail,
  type MyRole,
  type NewInvite,
  type WeekendDeleteImpact,
  type WeekendInput,
} from '~/data/admin'
import { createChat } from '~/data/chat'
import { failed, type Loaded } from '~/data/result'
import { translateProfileError } from '~/data/profile'

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error'

/** No backend configured: the same sentence every layer gives for it. */
const NO_BACKEND = translateProfileError('no backend configured')

/**
 * The Orga tab's content sections (SPEC.md §4.6, #23, #24): Geburtstage,
 * Wochenenden, Einladungen. Every call is an admin function of
 * `app/data/admin.ts`; the database refuses anybody else ("Das kann nur die
 * Orga."), so this store only reads, sends and keeps what came back. Retiring
 * and restoring a weekend is optimistic (the row moves at once and comes back
 * with the sentence when refused); creating and revoking wait for the answer,
 * because what follows (the QR code, a refused signup) depends on it.
 */
export const useOrgaContentStore = defineStore('orgaContent', () => {
  function api() {
    const client = useBackend()
    return client ? { admin: createAdmin(client), chat: createChat(client) } : null
  }

  // ------------------------------------------------------------------ role

  /** Whether she is the host: only the host sees "Gratulieren". */
  const role = ref<MyRole | null>(null)

  async function loadRole() {
    const repo = api()
    if (!repo) return
    const result = await repo.admin.myRole()
    if (result.data) role.value = result.data
  }

  // ------------------------------------------------------------- birthdays

  /** Today until the end of the month (at least the coming week). */
  const upcoming = ref<Birthday[]>([])
  const upcomingStatus = ref<LoadStatus>('idle')
  const upcomingError = ref<string | null>(null)

  async function loadUpcoming(from: string, to: string) {
    const repo = api()
    if (!repo) return void ((upcomingStatus.value = 'error'), (upcomingError.value = NO_BACKEND))
    if (upcomingStatus.value !== 'ready') upcomingStatus.value = 'loading'
    const result = await repo.admin.birthdays(from, to)
    if (result.error !== null) {
      upcomingError.value = result.error
      upcomingStatus.value = 'error'
      return
    }
    upcoming.value = result.data
    upcomingError.value = null
    upcomingStatus.value = 'ready'
  }

  /** The month view: birthdays keyed by `YYYY-MM`. */
  const months = ref<Record<string, Birthday[]>>({})
  const monthStatus = ref<LoadStatus>('idle')
  const monthError = ref<string | null>(null)

  async function loadMonth(key: string, from: string, to: string) {
    const repo = api()
    if (!repo) return void ((monthStatus.value = 'error'), (monthError.value = NO_BACKEND))
    if (!months.value[key]) monthStatus.value = 'loading'
    const result = await repo.admin.birthdays(from, to)
    if (result.error !== null) {
      monthError.value = result.error
      monthStatus.value = 'error'
      return
    }
    months.value = { ...months.value, [key]: result.data }
    monthError.value = null
    monthStatus.value = 'ready'
  }

  /** "Gratulieren": the host opens (or finds) the conversation; resolves to its id. */
  const congratulating = ref<string | null>(null)
  const congratulateError = ref<string | null>(null)

  async function congratulate(memberId: string): Promise<string | null> {
    const repo = api()
    if (!repo || congratulating.value) return null
    congratulating.value = memberId
    congratulateError.value = null
    try {
      const result = await repo.chat.hostOpen(memberId)
      if (result.error !== null) {
        congratulateError.value = result.error
        return null
      }
      return result.data
    } finally {
      congratulating.value = null
    }
  }

  // -------------------------------------------------------------- weekends

  const weekends = ref<AdminWeekend[]>([])
  const weekendsStatus = ref<LoadStatus>('idle')
  const weekendsError = ref<string | null>(null)

  async function loadWeekends() {
    const repo = api()
    if (!repo) return void ((weekendsStatus.value = 'error'), (weekendsError.value = NO_BACKEND))
    if (weekendsStatus.value !== 'ready') weekendsStatus.value = 'loading'
    const result = await repo.admin.weekends()
    if (result.error !== null) {
      weekendsError.value = result.error
      weekendsStatus.value = 'error'
      return
    }
    weekends.value = result.data
    weekendsError.value = null
    weekendsStatus.value = 'ready'
  }

  const weekendById = (id: string) => weekends.value.find((w) => w.id === id) ?? null

  /** Attendees by weekend id. */
  const attendees = ref<Record<string, Attendee[]>>({})
  const attendeesError = ref<string | null>(null)

  async function loadAttendees(weekendId: string) {
    const repo = api()
    if (!repo) return
    const result = await repo.admin.weekendAttendees(weekendId)
    if (result.error !== null) {
      attendeesError.value = result.error
      return
    }
    attendeesError.value = null
    attendees.value = { ...attendees.value, [weekendId]: result.data }
  }

  /** Create or edit; the list is read again so the groups and counts are the database's. */
  async function saveWeekend(input: WeekendInput): Promise<Loaded<string>> {
    const repo = api()
    if (!repo) return failed(NO_BACKEND)
    const result = await repo.admin.saveWeekend(input)
    if (result.error === null) await loadWeekends()
    return result
  }

  /**
   * "Beenden" / "Wieder aktivieren": optimistic. The row changes group at once
   * (retired, or back where its dates put it after the reload) and returns with
   * the sentence when the database refuses.
   */
  async function setWeekendActive(id: string, isActive: boolean): Promise<string | null> {
    const repo = api()
    const before = weekendById(id)
    if (!repo || !before) return NO_BACKEND
    const index = weekends.value.indexOf(before)
    const optimistic: AdminWeekend = { ...before, isActive, state: isActive ? before.state : 'retired' }
    weekends.value.splice(index, 1, optimistic)
    const result = await repo.admin.saveWeekend({
      id,
      title: before.title,
      startsOn: before.startsOn,
      endsOn: before.endsOn,
      location: before.location,
      isActive,
    })
    if (result.error !== null) {
      const now = weekends.value.findIndex((w) => w.id === id)
      if (now >= 0) weekends.value.splice(now, 1, before)
      return result.error
    }
    await loadWeekends()
    return null
  }

  /** "Wochenende löschen": what goes with it (read from the database for the question). */
  async function weekendDeleteImpact(id: string): Promise<Loaded<WeekendDeleteImpact>> {
    const repo = api()
    if (!repo) return failed(NO_BACKEND)
    return repo.admin.weekendDeleteImpact(id)
  }

  /** Deletes a retired weekend for good; on success it is out of the list. Resolves to the sentence on refusal. */
  async function deleteWeekend(id: string): Promise<string | null> {
    const repo = api()
    if (!repo) return NO_BACKEND
    const result = await repo.admin.deleteWeekend(id)
    if (result.error !== null) return result.error
    weekends.value = weekends.value.filter((w) => w.id !== id)
    const { [id]: _gone, ...rest } = attendees.value
    attendees.value = rest
    await loadWeekends()
    return null
  }

  // --------------------------------------------------------------- invites

  const invites = ref<Invite[]>([])
  const invitesStatus = ref<LoadStatus>('idle')
  const invitesError = ref<string | null>(null)

  async function loadInvites() {
    const repo = api()
    if (!repo) return void ((invitesStatus.value = 'error'), (invitesError.value = NO_BACKEND))
    if (invitesStatus.value !== 'ready') invitesStatus.value = 'loading'
    const result = await repo.admin.invites()
    if (result.error !== null) {
      invitesError.value = result.error
      invitesStatus.value = 'error'
      return
    }
    invites.value = result.data
    invitesError.value = null
    invitesStatus.value = 'ready'
  }

  const invite = ref<InviteDetail | null>(null)
  const inviteStatus = ref<LoadStatus>('idle')
  const inviteError = ref<string | null>(null)

  async function loadInvite(id: string) {
    const repo = api()
    if (!repo) return void ((inviteStatus.value = 'error'), (inviteError.value = NO_BACKEND))
    if (invite.value?.id !== id) {
      invite.value = null
      inviteStatus.value = 'loading'
    }
    const result = await repo.admin.invite(id)
    if (result.error !== null) {
      inviteError.value = result.error
      inviteStatus.value = 'error'
      return
    }
    invite.value = result.data
    inviteError.value = null
    inviteStatus.value = 'ready'
  }

  async function createInvite(input: NewInvite): Promise<Loaded<{ id: string; code: string }>> {
    const repo = api()
    if (!repo) return failed(NO_BACKEND)
    const result = await repo.admin.createInvite(input)
    if (result.error === null) void loadInvites()
    return result
  }

  /** "Widerrufen", confirmed. Waits for the database, then reads the code again. */
  async function revokeInvite(id: string): Promise<string | null> {
    const repo = api()
    if (!repo) return NO_BACKEND
    const result = await repo.admin.revokeInvite(id)
    if (result.error !== null) return result.error
    await Promise.all([loadInvite(id), loadInvites()])
    return null
  }

  return {
    role,
    loadRole,
    upcoming,
    upcomingStatus,
    upcomingError,
    loadUpcoming,
    months,
    monthStatus,
    monthError,
    loadMonth,
    congratulating,
    congratulateError,
    congratulate,
    weekends,
    weekendsStatus,
    weekendsError,
    loadWeekends,
    weekendById,
    attendees,
    attendeesError,
    loadAttendees,
    saveWeekend,
    setWeekendActive,
    weekendDeleteImpact,
    deleteWeekend,
    invites,
    invitesStatus,
    invitesError,
    loadInvites,
    invite,
    inviteStatus,
    inviteError,
    loadInvite,
    createInvite,
    revokeInvite,
  }
})
