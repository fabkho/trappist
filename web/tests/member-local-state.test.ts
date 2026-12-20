import { describe, expect, it } from 'vitest'
import { clearMemberLocalState, isMemberLocalStateKey, memberLocalStateKeys } from '@/utils/memberLocalState'
import { featureIntroSeenKey } from '@/composables/useFeatureIntro'
import { communityGlobeDotKey } from '@/composables/useCommunityGlobeDot'

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    get length() {
      return data.size
    },
    key: (index: number) => [...data.keys()][index] ?? null,
    removeItem: (key: string) => void data.delete(key),
    has: (key: string) => data.has(key),
    keys: () => [...data.keys()],
  }
}

describe('member-scoped local state', () => {
  const ida = '11111111-1111-4111-8111-111111111111'
  const berit = '22222222-2222-4222-8222-222222222222'

  it('recognises her id as a whole segment and not as part of another key', () => {
    expect(isMemberLocalStateKey(featureIntroSeenKey('2026-12', ida), ida)).toBe(true)
    expect(isMemberLocalStateKey(communityGlobeDotKey(ida), ida)).toBe(true)
    expect(isMemberLocalStateKey(`trappist:feed:pinned-seen:${ida}`, ida)).toBe(true)
    expect(isMemberLocalStateKey(`trappist:feed:visibility:${ida}`, ida)).toBe(true)
    expect(isMemberLocalStateKey(`trappist.chatQueue.${ida}`, ida)).toBe(true)
    expect(isMemberLocalStateKey(`trappist.chatQueue.${ida}.tab1`, ida)).toBe(true)
    expect(isMemberLocalStateKey(`trappist.push.${ida}`, ida)).toBe(true)
    expect(isMemberLocalStateKey(`trappist.pushPrompt.${ida}`, ida)).toBe(true)
    expect(isMemberLocalStateKey(`trappist.wizardDraft.${ida}`, ida)).toBe(true)
    expect(isMemberLocalStateKey(`trappist.saveQueue.${ida}`, ida)).toBe(true)
    expect(isMemberLocalStateKey(`trappist.buddyPeeks.${ida}`, ida)).toBe(true)
    expect(isMemberLocalStateKey(`trappist:feature-intro:2026-12:${ida}x`, ida)).toBe(false)
    expect(isMemberLocalStateKey('trappist:whats-new', ida)).toBe(false)
    expect(isMemberLocalStateKey('', ida)).toBe(false)
  })

  it('removes only her keys and leaves another member and device-wide keys intact', () => {
    const storage = memoryStorage({
      [featureIntroSeenKey('2026-12', ida)]: '1',
      [communityGlobeDotKey(ida)]: '1',
      [`trappist:feed:pinned-seen:${ida}`]: 'post-1',
      [`trappist:feed:visibility:${ida}`]: 'friends',
      [`trappist.chatQueue.${ida}`]: '{}',
      [`trappist.wizardDraft.${ida}`]: '{}',
      [featureIntroSeenKey('2026-12', berit)]: '1',
      [communityGlobeDotKey(berit)]: '1',
      'trappist:whats-new': '1.35.1',
      'trappist.theme': 'paper',
    })

    expect(memberLocalStateKeys(storage, ida)).toHaveLength(6)
    clearMemberLocalState(ida, storage)

    expect(storage.keys()).toEqual([
      featureIntroSeenKey('2026-12', berit),
      communityGlobeDotKey(berit),
      'trappist:whats-new',
      'trappist.theme',
    ])
  })

  it('clears through window.localStorage when no store is passed, and does not throw when blocked', () => {
    const removed: string[] = []
    const backing = memoryStorage({
      [featureIntroSeenKey('2026-12', ida)]: '1',
      [communityGlobeDotKey(ida)]: '1',
    })
    const fakeWindow = {
      localStorage: {
        ...backing,
        removeItem: (key: string) => {
          removed.push(key)
          backing.removeItem(key)
        },
      },
    }
    const original = (globalThis as { window?: unknown }).window
    ;(globalThis as { window?: unknown }).window = fakeWindow
    try {
      clearMemberLocalState(ida)
      expect(removed.sort()).toEqual([communityGlobeDotKey(ida), featureIntroSeenKey('2026-12', ida)].sort())
    } finally {
      ;(globalThis as { window?: unknown }).window = original
    }

    ;(globalThis as { window?: unknown }).window = {
      get localStorage() {
        throw new Error('storage blocked')
      },
    }
    try {
      expect(() => clearMemberLocalState(ida)).not.toThrow()
    } finally {
      ;(globalThis as { window?: unknown }).window = original
    }
  })
})
