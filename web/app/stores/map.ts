import { defineStore } from 'pinia'
import { createMembers, type MapMember } from '~/data/members'
import { createProfile, type Weekend } from '~/data/profile'
import { isLonely, membersFor, orderWeekends, ownWeekendIds, restoreFilter } from '~/components/map/weekends'

export type MapStatus = 'idle' | 'loading' | 'ready' | 'error'

/** Where the camera was when she left the tab, so coming back does not start over. */
export type Camera = { center: [number, number]; zoom: number }

/** The filter outlives the tab within a browser session (#13), per member. */
const filterKey = (memberId: string) => `trappist.map.weekend.${memberId}`

/**
 * The map tab (SPEC.md §4.3): who is on it, the weekends to filter by and the
 * filter itself. Kept across tab switches; a different member on this device
 * starts from nothing (`open`).
 */
export const useMapStore = defineStore('map', () => {
  const ownerId = ref<string | null>(null)
  const members = ref<MapMember[]>([])
  const weekends = ref<Weekend[]>([])
  const status = ref<MapStatus>('idle')
  /** The data layer's sentence when the last load failed; what is already here stays shown. */
  const error = ref<string | null>(null)
  /** `null` is "Alle". */
  const weekendId = ref<string | null>(null)
  const camera = ref<Camera | null>(null)
  /** The markers' first Drop has played this session; a return to the tab just shows them. */
  const dropped = ref(false)

  const me = computed(() => members.value.find((m) => m.isMe) ?? null)
  const visible = computed(() => membersFor(members.value, weekendId.value))
  const lonely = computed(() => status.value === 'ready' && isLonely(visible.value))
  /** Her own weekends: their chips carry the mark (#13, docs/DESIGN.md §8). */
  const own = computed(() => ownWeekendIds(me.value))
  /** The chips after "Alle": her own weekends first (the host is at all of them: the catalogue's order). */
  const chips = computed(() => orderWeekends(weekends.value, own.value))

  /** The data layer for the current session. Null without a configured backend. */
  function api() {
    const client = useBackend()
    return client ? { members: createMembers(client), profile: createProfile(client) } : null
  }

  /**
   * The tab opens: for another member than last time, forget everything first.
   * Loads on the first visit and refreshes quietly on every later one.
   */
  async function open(memberId: string) {
    if (ownerId.value !== memberId) {
      reset()
      ownerId.value = memberId
      weekendId.value = window.sessionStorage.getItem(filterKey(memberId)) || null
    }
    await load()
  }

  async function load() {
    const data = api()
    if (!data) {
      status.value = 'error'
      error.value = 'no backend configured'
      return
    }
    if (status.value !== 'ready') status.value = 'loading'
    const [loadedMembers, loadedWeekends] = await Promise.all([
      data.members.listMapMembers(),
      data.profile.listActiveWeekends(),
    ])
    // Weekends that could not be loaded only cost the chips; the members are the map.
    if (loadedWeekends.data) {
      weekends.value = loadedWeekends.data
      weekendId.value = restoreFilter(weekendId.value, loadedWeekends.data)
    }
    if (loadedMembers.error) {
      error.value = loadedMembers.error
      // Members already on the map stay; only a first load that failed is an error state.
      status.value = members.value.length ? 'ready' : 'error'
      return
    }
    members.value = loadedMembers.data
    error.value = null
    status.value = 'ready'
  }

  function select(id: string | null) {
    weekendId.value = id
    if (!ownerId.value) return
    if (id) window.sessionStorage.setItem(filterKey(ownerId.value), id)
    else window.sessionStorage.removeItem(filterKey(ownerId.value))
  }

  function reset() {
    ownerId.value = null
    members.value = []
    weekends.value = []
    status.value = 'idle'
    error.value = null
    weekendId.value = null
    camera.value = null
    dropped.value = false
  }

  return {
    ownerId,
    members,
    weekends,
    status,
    error,
    weekendId,
    camera,
    dropped,
    me,
    visible,
    lonely,
    chips,
    own,
    open,
    load,
    select,
    reset,
  }
})
