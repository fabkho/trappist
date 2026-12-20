import { computed, getCurrentScope, onScopeDispose, ref, type ComputedRef, type Ref } from 'vue'
import { removeFromSelection, toggleSelection } from '~/data/chatListPure'

/**
 * Selection for the Friends chat list (F6a): a row held for ~450 ms enters
 * selection mode and selects that row (WhatsApp style); while selecting, a tap
 * toggles a row instead of opening the chat; the click the browser generates
 * after a long press is swallowed so the gesture does not select and unselect
 * in one go. Pure framework code — no Nuxt auto-imports, no stores — so the
 * unit project can test it in plain Node.
 *
 * A normal press is not captured: pointer capture retargets the pointer's
 * events (and the click computed from them) to the row and can outlive the
 * gesture when the row's content changes under the finger, stealing the next
 * tap on another row or a header action. The window only watches the press
 * until it ends, and the post-hold click is swallowed for that one row id
 * only, never for the next tap.
 *
 * F6b contract:
 * - bind each row's pointer events to `pressHandlers(row.id)` and call
 *   `onRowClick(row.id, event)` from the row's click handler; navigate only
 *   when it returns `false` (the caller ignores `true`: toggled or swallowed).
 * - while selection mode is active rows are plain tap targets: no hold timer,
 *   no window listeners and no capture; a click toggles them.
 * - no toolbar button: the row menu item „Auswählen“ calls
 *   `toggleFromMenu(row.id)`, which enters or leaves selection the same way a
 *   long press and a tap in selection mode do.
 */

export type ListSelectionOptions = {
  /** How long the finger rests on a row before selection mode starts. */
  holdMs?: number
  /** How far the finger may drift (px) before the hold is cancelled. */
  moveTolerance?: number
}

/** The parts of a pointer event the row handlers read; a DOM `PointerEvent` fits. */
export type PressPointerEvent = {
  pointerId?: number
  button?: number
  isPrimary?: boolean
  clientX?: number
  clientY?: number
  preventDefault?: () => void
  currentTarget?: unknown
}

type ClickEvent = { preventDefault?: () => void }

export type RowPressHandlers = {
  onPointerdown: (event: PressPointerEvent) => void
  onPointermove: (event: PressPointerEvent) => void
  onPointerup: (event: PressPointerEvent) => void
  onPointercancel: (event: PressPointerEvent) => void
  onContextmenu: (event: ClickEvent) => void
}

type PressState = {
  id: string
  pointerId: number | undefined
  startX: number
  startY: number
  timer: ReturnType<typeof setTimeout> | null
  longPressed: boolean
}

/** Long enough for the browser's synthetic click after a hold, short enough not to leak into a later tap. */
const CLICK_SUPPRESS_MS = 350

export function useListSelection(options: ListSelectionOptions = {}) {
  const holdMs = options.holdMs ?? 450
  const moveTolerance = options.moveTolerance ?? 10

  const selectedIds: Ref<string[]> = ref([])
  /** The one row whose release click must be swallowed after its long press; never a global click blocker. */
  const suppressedClickId: Ref<string | null> = ref(null)
  const selecting: ComputedRef<boolean> = computed(() => selectedIds.value.length > 0)
  const count: ComputedRef<number> = computed(() => selectedIds.value.length)

  const isSelected = (id: string) => selectedIds.value.includes(id)

  /** Adds the id and enters selection mode, keeping the order it was added in. */
  function select(id: string) {
    if (!selectedIds.value.includes(id)) selectedIds.value = [...selectedIds.value, id]
  }

  function toggle(id: string) {
    selectedIds.value = toggleSelection(selectedIds.value, id)
  }

  /** Drops every row and leaves selection mode. */
  function clear() {
    endPress()
    clearSuppressedClick()
    selectedIds.value = []
  }

  /** Drops the given ids; when none remain, selection mode ends with them. */
  function remove(ids: readonly string[]) {
    selectedIds.value = removeFromSelection(selectedIds.value, ids)
  }

  /** Row-menu fallback („Auswählen“): enters or toggles selection without a long press. */
  function toggleFromMenu(id: string) {
    endPress()
    clearSuppressedClick()
    toggle(id)
  }

  let press: PressState | null = null
  let scrollBound = false
  let suppressTimer: ReturnType<typeof setTimeout> | null = null
  const handlerCache = new Map<string, RowPressHandlers>()

  function clearSuppressedClick() {
    if (suppressTimer !== null) {
      clearTimeout(suppressTimer)
      suppressTimer = null
    }
    suppressedClickId.value = null
  }

  /** Arms the one-shot swallow for the row whose long press just ended. */
  function suppressClickFor(id: string) {
    clearSuppressedClick()
    suppressedClickId.value = id
    suppressTimer = setTimeout(() => {
      suppressTimer = null
      if (suppressedClickId.value === id) suppressedClickId.value = null
    }, CLICK_SUPPRESS_MS)
  }

  function onScroll() {
    if (press) endPress()
  }

  function bindScroll() {
    if (scrollBound || typeof window === 'undefined') return
    window.addEventListener('scroll', onScroll, true)
    scrollBound = true
  }

  function unbindScroll() {
    if (scrollBound && typeof window !== 'undefined') {
      window.removeEventListener('scroll', onScroll, true)
    }
    scrollBound = false
  }

  let pointerBound = false

  function onWindowPointermove(event: Event) {
    if (press) move(press, event as PressPointerEvent)
  }

  function onWindowPointerup(event: Event) {
    if (press) release(press, event as PressPointerEvent)
  }

  function onWindowPointercancel(event: Event) {
    if (press && samePointer(press, event as PressPointerEvent)) endPress()
  }

  /** Watches moves and the release outside the row too, so a drag-away cannot leave a dead press. */
  function bindPointer() {
    if (pointerBound || typeof window === 'undefined') return
    window.addEventListener('pointermove', onWindowPointermove)
    window.addEventListener('pointerup', onWindowPointerup)
    window.addEventListener('pointercancel', onWindowPointercancel)
    pointerBound = true
  }

  function unbindPointer() {
    if (pointerBound && typeof window !== 'undefined') {
      window.removeEventListener('pointermove', onWindowPointermove)
      window.removeEventListener('pointerup', onWindowPointerup)
      window.removeEventListener('pointercancel', onWindowPointercancel)
    }
    pointerBound = false
  }

  /** Stops the hold in flight (timer, scroll watch, window listeners) without selecting. */
  function endPress() {
    const current = press
    if (!current) return
    press = null
    if (current.timer !== null) clearTimeout(current.timer)
    unbindScroll()
    unbindPointer()
  }

  function samePointer(state: PressState, event: PressPointerEvent) {
    return event.pointerId === undefined || state.pointerId === undefined || event.pointerId === state.pointerId
  }

  function start(id: string, event: PressPointerEvent) {
    // Primary pointer only: right/middle mouse buttons and secondary touches are ignored.
    if (event.button !== undefined && event.button !== 0) return
    if (event.isPrimary === false) return

    endPress()
    // Any fresh press supersedes the previous hold's release click.
    clearSuppressedClick()
    // While selecting, rows are plain tap targets: the click toggles them, no hold timer or capture.
    if (selecting.value) return

    const state: PressState = {
      id,
      pointerId: event.pointerId,
      startX: event.clientX ?? 0,
      startY: event.clientY ?? 0,
      timer: null,
      longPressed: false,
    }
    state.timer = setTimeout(() => {
      if (press !== state) return
      state.timer = null
      state.longPressed = true
      select(id)
    }, holdMs)
    press = state
    bindScroll()
    bindPointer()
  }

  function move(state: PressState, event: PressPointerEvent) {
    if (press !== state || !samePointer(state, event)) return
    if (state.longPressed) return
    const dx = (event.clientX ?? state.startX) - state.startX
    const dy = (event.clientY ?? state.startY) - state.startY
    if (Math.hypot(dx, dy) > moveTolerance) endPress()
  }

  function release(state: PressState, event: PressPointerEvent) {
    if (press !== state || !samePointer(state, event)) return
    const completed = state.longPressed
    endPress()
    // Swallow only this row's click after a completed hold; the next tap is a fresh press.
    if (completed) suppressClickFor(state.id)
  }

  function pressHandlers(id: string): RowPressHandlers {
    const cached = handlerCache.get(id)
    if (cached) return cached
    const handlers: RowPressHandlers = {
      onPointerdown: (event) => start(id, event),
      onPointermove: (event) => {
        if (press?.id === id) move(press, event)
      },
      onPointerup: (event) => {
        if (press?.id === id) release(press, event)
      },
      onPointercancel: (event) => {
        if (press?.id === id && samePointer(press, event)) endPress()
      },
      onContextmenu: (event) => {
        // The browser's own context menu is suppressed only while a hold is in flight.
        if (press) event.preventDefault?.()
      },
    }
    handlerCache.set(id, handlers)
    return handlers
  }

  /**
   * The row's click: returns `true` when the click was handled here (swallowed
   * after a long press, or toggled in selection mode, with the default
   * prevented), `false` when the caller's link navigation should run.
   */
  function onRowClick(id: string, event?: ClickEvent): boolean {
    if (suppressedClickId.value === id) {
      clearSuppressedClick()
      event?.preventDefault?.()
      return true
    }
    if (!selecting.value) return false
    toggle(id)
    event?.preventDefault?.()
    return true
  }

  function dispose() {
    endPress()
    clearSuppressedClick()
    handlerCache.clear()
  }

  if (getCurrentScope()) onScopeDispose(dispose)

  return {
    selectedIds,
    selecting,
    count,
    isSelected,
    select,
    toggle,
    clear,
    remove,
    toggleFromMenu,
    pressHandlers,
    onRowClick,
  }
}
