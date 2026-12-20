import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, type EffectScope } from 'vue'
import { useListSelection, type ListSelectionOptions, type PressPointerEvent } from '@/composables/useListSelection'

/**
 * The Friends chat list's selection composable (F6a) in plain Node: fake timers
 * drive the ~450 ms hold, plain pointer-event objects stand in for the DOM, and
 * an `effectScope` stands in for the component that unmounts.
 */

type TestPointerEvent = PressPointerEvent & {
  preventDefault: ReturnType<typeof vi.fn>
  currentTarget: { setPointerCapture: ReturnType<typeof vi.fn>; releasePointerCapture: ReturnType<typeof vi.fn> }
}

const pointer = (over: Partial<PressPointerEvent> = {}): TestPointerEvent => ({
  pointerId: 1,
  button: 0,
  isPrimary: true,
  clientX: 0,
  clientY: 0,
  preventDefault: vi.fn(),
  currentTarget: { setPointerCapture: vi.fn(), releasePointerCapture: vi.fn() },
  ...over,
})

const clickEvent = () => ({ preventDefault: vi.fn() })

const scopes: EffectScope[] = []
const setup = (options?: ListSelectionOptions) => {
  const scope = effectScope()
  scopes.push(scope)
  const selection = scope.run(() => useListSelection(options))!
  return { scope, selection }
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  while (scopes.length) scopes.pop()!.stop()
  Reflect.deleteProperty(globalThis, 'window')
  vi.useRealTimers()
})

describe('useListSelection', () => {
  it('long press selects the row and enters selection mode', () => {
    const { selection } = setup()
    const handlers = selection.pressHandlers('a')
    const down = pointer()
    handlers.onPointerdown(down)
    // A normal first press must not capture yet: a short tap's link click has to reach the link.
    expect(down.currentTarget.setPointerCapture).not.toHaveBeenCalled()

    vi.advanceTimersByTime(449)
    expect(selection.selecting.value).toBe(false)
    expect(selection.selectedIds.value).toEqual([])
    expect(down.currentTarget.setPointerCapture).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)
    // No pointer capture at all: capture would retarget later pointer events and can outlive the gesture.
    expect(down.currentTarget.setPointerCapture).not.toHaveBeenCalled()
    expect(selection.selecting.value).toBe(true)
    expect(selection.selectedIds.value).toEqual(['a'])
    expect(selection.isSelected('a')).toBe(true)
    expect(selection.count.value).toBe(1)

    handlers.onPointerup(pointer())
    expect(down.currentTarget.releasePointerCapture).not.toHaveBeenCalled()
  })

  it('short press does not select and the click passes through', () => {
    const { selection } = setup()
    const handlers = selection.pressHandlers('a')
    const down = pointer()
    handlers.onPointerdown(down)
    vi.advanceTimersByTime(200)
    handlers.onPointerup(pointer())

    expect(down.currentTarget.setPointerCapture).not.toHaveBeenCalled()
    expect(selection.selecting.value).toBe(false)
    const ev = clickEvent()
    expect(selection.onRowClick('a', ev)).toBe(false)
    expect(ev.preventDefault).not.toHaveBeenCalled()
    expect(selection.selectedIds.value).toEqual([])
  })

  it('the click after a recognised hold is swallowed and prevents default', () => {
    const { selection } = setup()
    const handlers = selection.pressHandlers('a')
    const down = pointer()
    handlers.onPointerdown(down)
    vi.advanceTimersByTime(450)
    expect(down.currentTarget.setPointerCapture).not.toHaveBeenCalled()
    handlers.onPointerup(pointer())

    const ev = clickEvent()
    expect(selection.onRowClick('a', ev)).toBe(true)
    expect(ev.preventDefault).toHaveBeenCalled()
    expect(selection.selectedIds.value).toEqual(['a'])
  })

  it('movement beyond tolerance cancels the hold, movement within it does not', () => {
    const { selection } = setup()
    const handlers = selection.pressHandlers('b')

    handlers.onPointerdown(pointer({ clientX: 10, clientY: 10 }))
    handlers.onPointermove(pointer({ clientX: 18, clientY: 14 }))
    vi.advanceTimersByTime(450)
    expect(selection.selectedIds.value).toEqual(['b'])

    const { selection: other } = setup()
    const otherHandlers = other.pressHandlers('a')
    otherHandlers.onPointerdown(pointer({ clientX: 10, clientY: 10 }))
    otherHandlers.onPointermove(pointer({ clientX: 25, clientY: 10 }))
    vi.advanceTimersByTime(500)
    expect(other.selecting.value).toBe(false)
    expect(other.selectedIds.value).toEqual([])
  })

  it('pointercancel cancels the hold', () => {
    const { selection } = setup()
    const handlers = selection.pressHandlers('a')
    handlers.onPointerdown(pointer())
    handlers.onPointercancel(pointer())
    vi.advanceTimersByTime(500)
    expect(selection.selecting.value).toBe(false)
  })

  it('window pointerup ends a press that left the row before the hold', () => {
    const win = new EventTarget()
    ;(globalThis as Record<string, unknown>).window = win
    const { selection } = setup()
    const handlers = selection.pressHandlers('a')
    const down = pointer()
    handlers.onPointerdown(down)
    const up = Object.assign(new Event('pointerup'), { pointerId: 1 })
    win.dispatchEvent(up)
    vi.advanceTimersByTime(1000)
    expect(selection.selecting.value).toBe(false)
    expect(down.currentTarget.setPointerCapture).not.toHaveBeenCalled()
  })

  it('window pointermove beyond tolerance cancels the hold and pointercancel ends it', () => {
    const win = new EventTarget()
    ;(globalThis as Record<string, unknown>).window = win
    const { selection } = setup()
    const handlers = selection.pressHandlers('a')
    handlers.onPointerdown(pointer({ clientX: 10, clientY: 10 }))
    win.dispatchEvent(Object.assign(new Event('pointermove'), { pointerId: 1, clientX: 40, clientY: 10 }))
    vi.advanceTimersByTime(1000)
    expect(selection.selecting.value).toBe(false)

    const { selection: other } = setup()
    other.pressHandlers('b').onPointerdown(pointer({ clientX: 10, clientY: 10 }))
    win.dispatchEvent(Object.assign(new Event('pointercancel'), { pointerId: 1 }))
    vi.advanceTimersByTime(1000)
    expect(other.selecting.value).toBe(false)
  })

  it('scroll cancels the hold', () => {
    const win = new EventTarget()
    ;(globalThis as Record<string, unknown>).window = win
    const { selection } = setup()
    const handlers = selection.pressHandlers('a')
    handlers.onPointerdown(pointer())
    win.dispatchEvent(new Event('scroll'))
    vi.advanceTimersByTime(500)
    expect(selection.selecting.value).toBe(false)
  })

  it('ignores right/middle mouse buttons and secondary pointers', () => {
    const { selection } = setup()
    const handlers = selection.pressHandlers('a')

    handlers.onPointerdown(pointer({ button: 2 }))
    handlers.onPointerdown(pointer({ button: 1 }))
    handlers.onPointerdown(pointer({ isPrimary: false }))
    vi.advanceTimersByTime(1000)
    expect(selection.selecting.value).toBe(false)
  })

  it('prevents the context menu only while a hold is active', () => {
    const { selection } = setup()
    const handlers = selection.pressHandlers('a')

    const idle = clickEvent()
    handlers.onContextmenu(idle)
    expect(idle.preventDefault).not.toHaveBeenCalled()

    handlers.onPointerdown(pointer())
    const holding = clickEvent()
    handlers.onContextmenu(holding)
    expect(holding.preventDefault).toHaveBeenCalled()

    vi.advanceTimersByTime(450)
    const completed = clickEvent()
    handlers.onContextmenu(completed)
    expect(completed.preventDefault).toHaveBeenCalled()

    handlers.onPointerup(pointer())
    const after = clickEvent()
    handlers.onContextmenu(after)
    expect(after.preventDefault).not.toHaveBeenCalled()
  })

  it('swallows the click generated by a completed long press', () => {
    const { selection } = setup()
    const handlers = selection.pressHandlers('a')
    handlers.onPointerdown(pointer())
    vi.advanceTimersByTime(450)
    handlers.onPointerup(pointer())

    const ev = clickEvent()
    expect(selection.onRowClick('a', ev)).toBe(true)
    expect(ev.preventDefault).toHaveBeenCalled()
    // The swallow did not toggle the newly selected row.
    expect(selection.selectedIds.value).toEqual(['a'])

    // The next click in selection mode is a normal toggle.
    const next = clickEvent()
    expect(selection.onRowClick('a', next)).toBe(true)
    expect(next.preventDefault).toHaveBeenCalled()
    expect(selection.selectedIds.value).toEqual([])
    expect(selection.selecting.value).toBe(false)
  })

  it('in selection mode a click toggles a row and prevents default; outside it navigates', () => {
    const { selection } = setup()
    expect(selection.onRowClick('a', clickEvent())).toBe(false)

    selection.select('a')
    const on = clickEvent()
    expect(selection.onRowClick('b', on)).toBe(true)
    expect(on.preventDefault).toHaveBeenCalled()
    expect(selection.selectedIds.value).toEqual(['a', 'b'])

    const off = clickEvent()
    expect(selection.onRowClick('b', off)).toBe(true)
    expect(off.preventDefault).toHaveBeenCalled()
    expect(selection.selectedIds.value).toEqual(['a'])
    expect(selection.selecting.value).toBe(true)

    expect(selection.onRowClick('a', clickEvent())).toBe(true)
    expect(selection.selectedIds.value).toEqual([])
    expect(selection.selecting.value).toBe(false)
  })

  it('clear and remove drop ids and leave selection mode when none remain', () => {
    const { selection } = setup()
    selection.toggle('a')
    selection.toggle('b')
    selection.toggle('c')
    expect(selection.selectedIds.value).toEqual(['a', 'b', 'c'])

    selection.remove(['b', 'c'])
    expect(selection.selectedIds.value).toEqual(['a'])
    expect(selection.selecting.value).toBe(true)

    selection.remove(['a'])
    expect(selection.selectedIds.value).toEqual([])
    expect(selection.selecting.value).toBe(false)

    selection.toggleFromMenu('x')
    selection.toggleFromMenu('y')
    selection.clear()
    expect(selection.selectedIds.value).toEqual([])
    expect(selection.selecting.value).toBe(false)
  })

  it('toggleFromMenu enters and leaves selection without a long press', () => {
    const { selection } = setup()
    selection.toggleFromMenu('a')
    expect(selection.selecting.value).toBe(true)
    expect(selection.selectedIds.value).toEqual(['a'])

    selection.toggleFromMenu('a')
    expect(selection.selectedIds.value).toEqual([])
    expect(selection.selecting.value).toBe(false)
  })

  it('cleans up the hold timer on unmount', () => {
    const { scope, selection } = setup()
    selection.pressHandlers('a').onPointerdown(pointer())
    expect(vi.getTimerCount()).toBe(1)

    scope.stop()
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(1000)
    expect(selection.selecting.value).toBe(false)
    expect(selection.selectedIds.value).toEqual([])
  })

  it('a hold whose synthetic click never arrives does not swallow the next row tap', () => {
    const { selection } = setup()
    const a = selection.pressHandlers('a')
    a.onPointerdown(pointer())
    vi.advanceTimersByTime(450)
    a.onPointerup(pointer())
    // The browser emitted no click for the hold (its pointerdown target was the removed link).
    const b = selection.pressHandlers('b')
    b.onPointerdown(pointer())
    b.onPointerup(pointer())
    const ev = clickEvent()
    expect(selection.onRowClick('b', ev)).toBe(true)
    expect(ev.preventDefault).toHaveBeenCalled()
    expect(selection.selectedIds.value).toEqual(['a', 'b'])
  })

  it('tapping a row while selecting is a plain click: no hold timer, no window press, one toggle', () => {
    const win = new EventTarget()
    ;(globalThis as Record<string, unknown>).window = win
    const { selection } = setup()
    selection.select('a')
    const handlers = selection.pressHandlers('b')
    handlers.onPointerdown(pointer())
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(1000)
    expect(selection.selectedIds.value).toEqual(['a'])
    handlers.onPointerup(pointer())
    expect(selection.onRowClick('b', clickEvent())).toBe(true)
    expect(selection.selectedIds.value).toEqual(['a', 'b'])
    expect(selection.onRowClick('b', clickEvent())).toBe(true)
    expect(selection.selectedIds.value).toEqual(['a'])
  })

  it('the post-hold click swallow applies only to the held row and expires', () => {
    const { selection } = setup()
    const a = selection.pressHandlers('a')
    a.onPointerdown(pointer())
    vi.advanceTimersByTime(450)
    a.onPointerup(pointer())

    // A click on another row toggles it instead of being swallowed.
    expect(selection.onRowClick('b', clickEvent())).toBe(true)
    expect(selection.selectedIds.value).toEqual(['a', 'b'])

    // The held row's own stale release click is swallowed once.
    const stale = clickEvent()
    expect(selection.onRowClick('a', stale)).toBe(true)
    expect(stale.preventDefault).toHaveBeenCalled()
    expect(selection.selectedIds.value).toEqual(['a', 'b'])

    // Without any click at all the swallow expires, so a later click on the row still toggles.
    const { selection: other } = setup()
    const c = other.pressHandlers('c')
    c.onPointerdown(pointer())
    vi.advanceTimersByTime(450)
    c.onPointerup(pointer())
    vi.advanceTimersByTime(350)
    expect(other.onRowClick('c', clickEvent())).toBe(true)
    expect(other.selectedIds.value).toEqual([])
    expect(other.selecting.value).toBe(false)
  })

  it('clear cancels an in-flight hold and its pending swallow', () => {
    const { selection } = setup()
    const handlers = selection.pressHandlers('a')
    handlers.onPointerdown(pointer())
    vi.advanceTimersByTime(450)
    handlers.onPointerup(pointer())
    expect(selection.selectedIds.value).toEqual(['a'])
    selection.clear()
    vi.advanceTimersByTime(500)
    expect(selection.selectedIds.value).toEqual([])
    expect(selection.selecting.value).toBe(false)
  })
})
