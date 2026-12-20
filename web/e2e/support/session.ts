import type { Page } from '@playwright/test'
import type { Member } from '../../tests/support/member'
import { seedFeatureIntroSeen } from './feature-intro'

/**
 * Hands a fixture member's session to the page before the app starts, the way
 * supabase-js keeps it in localStorage, so a flow starts signed in without a
 * mailed code. The fixture's own client stops refreshing, so it cannot rotate
 * the token out from under the page. Several pages of one context may call it:
 * the first one to start writes the session, the others find it.
 */
export async function signInWithSession(page: Page, member: Member): Promise<void> {
  const { data } = await member.client.auth.getSession()
  if (!data.session) throw new Error('Fixture member has no session')
  member.client.auth.stopAutoRefresh()
  const key = (member.client.auth as unknown as { storageKey: string }).storageKey
  await seedFeatureIntroSeen(page, member.id)
  await page.addInitScript(
    ([storageKey, session]) => {
      if (!window.localStorage.getItem(storageKey)) window.localStorage.setItem(storageKey, session)
      addEventListener('DOMContentLoaded', () => {
        const style = document.createElement('style')
        style.textContent = '#nuxt-devtools-container { display: none !important; }'
        document.head.append(style)
      })
    },
    [key, JSON.stringify(data.session)] as const,
  )
}
