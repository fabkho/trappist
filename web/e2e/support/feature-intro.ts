import type { Page } from '@playwright/test'
import { currentFeatureIntro } from '../../app/copy/featureIntro'
import { featureIntroSeenKey } from '../../app/composables/useFeatureIntro'

/**
 * Marks the current one-time feature intro as already seen for `memberId` before
 * the app starts, so a flow about another screen is not blocked by its sheet on
 * Friends. Production behaviour is untouched; only the test session's
 * localStorage carries the marker the app itself writes when a member dismisses it.
 */
export async function seedFeatureIntroSeen(page: Page, memberId: string): Promise<void> {
  const key = featureIntroSeenKey(currentFeatureIntro.id, memberId)
  await page.addInitScript(([storageKey]) => {
    try {
      window.localStorage.setItem(storageKey, '1')
    } catch {
      // storage blocked: the flow will fail on the sheet instead of here
    }
  }, [key] as const)
}
