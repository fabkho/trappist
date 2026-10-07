import { expect, test } from '@playwright/test'
import { signUpMember } from '../tests/support/member'
import { sql } from '../tests/support/stack'
import { pushSeen, stubPush } from './support/push'
import { signInWithSession } from './support/session'

/**
 * Push on this device (#18), the one journey only a browser can prove: off →
 * the browser is asked once, on the tap → the device is stored for her → off
 * again takes it away. The browser's push side is a stand-in (`stubPush`); the
 * member and the database are real. The rest lives in Vitest: the device row's
 * states (tests/push.test.ts) and when the app asks, in every combination
 * (tests/push-prompt.test.ts).
 */
test('push on this device: off → asked once on the tap → on, and off again', async ({ page }) => {
  const ida = await signUpMember('Ida Schalter')
  const devices = () =>
    sql<{ endpoint: string }>('select endpoint from public.push_subscriptions where profile_id = $1', [ida.id])
  const row = page.getByTestId('settings.push')

  await stubPush(page, {})
  await signInWithSession(page, ida)
  await page.goto('/profil/einstellungen')
  await expect(page.getByTestId('settings.notifications')).toHaveAttribute('data-status', 'ready')
  await expect(row).toHaveAttribute('data-state', 'off')
  expect((await pushSeen(page)).asked).toBe(0)

  await page.getByTestId('settings.pushEnable').click()
  await expect(row).toHaveAttribute('data-state', 'on')
  const seen = await pushSeen(page)
  expect(seen.asked).toBe(1)
  expect((await devices()).map((d) => d.endpoint)).toEqual([seen.endpoint])

  await page.getByTestId('settings.pushDisable').click()
  await expect(row).toHaveAttribute('data-state', 'off')
  expect(await devices()).toEqual([])
  expect((await pushSeen(page)).unsubscribed).toBe(1)
})
