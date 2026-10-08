import { afterEach, describe, expect, it, vi } from 'vitest'
import { afterIdle } from '@/utils/idle'

describe('afterIdle', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('runs the task in an idle moment, within the timeout, and can be cancelled', () => {
    const request = vi.fn((_task: () => void, _options: { timeout: number }) => 7)
    const cancel = vi.fn()
    vi.stubGlobal('window', { requestIdleCallback: request, cancelIdleCallback: cancel })
    const task = vi.fn()
    const stop = afterIdle(task, { timeout: 1_000 })
    expect(request).toHaveBeenCalledWith(task, { timeout: 1_000 })
    stop()
    expect(cancel).toHaveBeenCalledWith(7)
  })

  it('falls back to a timer where there is no idle callback (Safari)', () => {
    vi.useFakeTimers()
    vi.stubGlobal('window', {})
    const task = vi.fn()
    afterIdle(task, { fallback: 300 })
    expect(task).not.toHaveBeenCalled()
    vi.advanceTimersByTime(300)
    expect(task).toHaveBeenCalledTimes(1)

    const cancelled = vi.fn()
    afterIdle(cancelled, { fallback: 300 })()
    vi.advanceTimersByTime(1_000)
    expect(cancelled).not.toHaveBeenCalled()
  })

  it('does nothing without a window', () => {
    vi.stubGlobal('window', undefined)
    const task = vi.fn()
    afterIdle(task)()
    expect(task).not.toHaveBeenCalled()
  })
})
