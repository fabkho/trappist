import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * One-time feature introductions (composables/useFeatureIntro.ts): unseen first, seen after any dismissal, kept per
 * intro id and member on the device, survives a reload (fresh module reading localStorage), and stays quiet where
 * there is no window or storage refuses. The module's own reactive record is reset between cases with `vi.resetModules`.
 */

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

function memoryStorage(over: Partial<StorageLike> = {}): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: vi.fn((key: string) => data.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => void data.set(key, value)),
    ...over,
  }
}

async function freshComposable() {
  vi.resetModules()
  return import('~/composables/useFeatureIntro')
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useFeatureIntro', () => {
  it('builds the key per intro id and member', async () => {
    const { featureIntroSeenKey } = await freshComposable()
    expect(featureIntroSeenKey('friends-select-communities-2026-12', 'm1')).toBe(
      'trappist:feature-intro:friends-select-communities-2026-12:m1',
    )
  })

  it('starts unseen, marks seen on dismiss, hides at once and writes the device record', async () => {
    const store = memoryStorage()
    vi.stubGlobal('window', { localStorage: store })
    const { featureIntroSeenKey, useFeatureIntro } = await freshComposable()
    const { beenSeen, markSeen } = useFeatureIntro()
    const intro = 'intro-first'
    const member = 'member-a'

    expect(beenSeen(intro, member)).toBe(false)
    markSeen(intro, member)
    expect(beenSeen(intro, member)).toBe(true)
    expect(store.getItem(featureIntroSeenKey(intro, member))).toBe('1')
  })

  it('stays seen after a reload (fresh module reading localStorage) and is per member and per intro', async () => {
    const store = memoryStorage()
    vi.stubGlobal('window', { localStorage: store })
    const first = await freshComposable()
    first.useFeatureIntro().markSeen('intro-one', 'member-a')

    // A new module instance is what a reload loads: only localStorage is left.
    const reloaded = await freshComposable()
    const { beenSeen } = reloaded.useFeatureIntro()
    expect(beenSeen('intro-one', 'member-a')).toBe(true)
    // Another member on the device and a future release with another id both start unseen.
    expect(beenSeen('intro-one', 'member-b')).toBe(false)
    expect(beenSeen('intro-two', 'member-a')).toBe(false)

    // A future intro appears once and then leaves its own record; the older one stays untouched.
    reloaded.useFeatureIntro().markSeen('intro-two', 'member-a')
    expect(beenSeen('intro-two', 'member-a')).toBe(true)
    expect(store.data.get(first.featureIntroSeenKey('intro-one', 'member-a'))).toBe('1')
    expect(store.data.get(reloaded.featureIntroSeenKey('intro-two', 'member-a'))).toBe('1')
  })

  it('is safe without a window (SSR): unseen, and marking does not throw', async () => {
    vi.stubGlobal('window', undefined)
    const { useFeatureIntro } = await freshComposable()
    const { beenSeen, markSeen } = useFeatureIntro()
    expect(typeof window).toBe('undefined')
    expect(beenSeen('intro-ssr', 'member-a')).toBe(false)
    expect(() => markSeen('intro-ssr', 'member-a')).not.toThrow()
    expect(beenSeen('intro-ssr', 'member-a')).toBe(false)
  })

  it('is safe when storage refuses: a failing setItem still hides this session and getItem failures read as unseen', async () => {
    const store = memoryStorage({
      setItem: vi.fn(() => {
        throw new Error('quota exceeded')
      }),
    })
    vi.stubGlobal('window', { localStorage: store })
    const { useFeatureIntro } = await freshComposable()
    const { beenSeen, markSeen } = useFeatureIntro()

    expect(beenSeen('intro-blocked', 'member-a')).toBe(false)
    expect(() => markSeen('intro-blocked', 'member-a')).not.toThrow()
    expect(beenSeen('intro-blocked', 'member-a')).toBe(true)

    const broken = await freshComposable()
    const failing = memoryStorage({
      getItem: vi.fn(() => {
        throw new Error('storage blocked')
      }),
    })
    vi.stubGlobal('window', { localStorage: failing })
    expect(() => broken.useFeatureIntro().beenSeen('intro-broken', 'member-a')).not.toThrow()
    expect(broken.useFeatureIntro().beenSeen('intro-broken', 'member-a')).toBe(false)

    // localStorage itself throwing on access is the same quiet unseen.
    const getter = vi.fn(() => {
      throw new Error('access denied')
    })
    vi.stubGlobal('window', {
      get localStorage() {
        return getter()
      },
    })
    const denied = await freshComposable()
    expect(() => denied.useFeatureIntro().beenSeen('intro-denied', 'member-a')).not.toThrow()
    expect(denied.useFeatureIntro().beenSeen('intro-denied', 'member-a')).toBe(false)
    expect(() => denied.useFeatureIntro().markSeen('intro-denied', 'member-a')).not.toThrow()
  })

  it('ignores a missing member id', async () => {
    const store = memoryStorage()
    vi.stubGlobal('window', { localStorage: store })
    const { useFeatureIntro } = await freshComposable()
    const { beenSeen, markSeen } = useFeatureIntro()
    expect(beenSeen('intro-null', null)).toBe(false)
    expect(() => markSeen('intro-null', null)).not.toThrow()
    expect(store.setItem).not.toHaveBeenCalled()
    expect(beenSeen('intro-null', null)).toBe(false)
  })
})
