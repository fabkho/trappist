import { expect, test, type Page } from '@playwright/test'
import { connectMembers } from '../tests/support/conversation'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { sql } from '../tests/support/stack'
import { pushSeen, stubPush, type PushStub } from './support/push'
import { signInWithSession } from './support/session'

/**
 * Push notifications on this device (#18): the row in Einstellungen in each
 * state, the one prompt in the Inbox after her first request or message, and
 * signing out taking this device's subscription along. The browser's push side
 * is a stand-in (`stubPush`); the members and the database are real.
 *
 * With `PUSH_SHOTS=<dir>` the flows also leave screenshots there.
 */

const SHOTS = process.env.PUSH_SHOTS

async function shot(page: Page, name: string, locator?: string) {
  if (!SHOTS) return
  await page.waitForTimeout(500)
  if (locator) await page.getByTestId(locator).scrollIntoViewIfNeeded()
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: name.startsWith('done') })
}

async function member(name: string): Promise<Member> {
  const m = await signUpMember(name)
  await completeMember(m)
  return m
}

async function devices(m: Member) {
  return sql<{ endpoint: string }>('select endpoint from public.push_subscriptions where profile_id = $1', [m.id])
}

async function openSettings(page: Page, m: Member, stub: PushStub) {
  await stubPush(page, stub)
  await signInWithSession(page, m)
  await page.goto('/profil/einstellungen')
  await expect(page.getByTestId('settings.notifications')).toHaveAttribute('data-status', 'ready')
}

const row = (page: Page) => page.getByTestId('settings.push')

// ------------------------------------------------------------ Einstellungen

test.describe('the device row in Einstellungen', () => {
  test('on an iPhone in Safari: install the app first', async ({ page }) => {
    const ida = await signUpMember('Ida Safari')
    await openSettings(page, ida, { supported: false, standalone: false })
    await expect(row(page)).toHaveAttribute('data-state', 'install')
    await expect(page.getByTestId('settings.pushLine')).toHaveText('Auf dem iPhone geht das nur in der App vom Home-Bildschirm.')
    await expect(page.getByTestId('settings.pushHow')).toContainText('Zum Home-Bildschirm')
    await expect(page.getByTestId('settings.pushEnable')).toHaveCount(0)
    await shot(page, 'settings-install')
  })

  test('a browser without push says so', async ({ page }) => {
    const ida = await signUpMember('Ida Alt')
    await openSettings(page, ida, { supported: false, standalone: true })
    await expect(row(page)).toHaveAttribute('data-state', 'unsupported')
    await expect(page.getByTestId('settings.pushLine')).toHaveText('Dieser Browser kann keine Benachrichtigungen empfangen.')
    await shot(page, 'settings-unsupported')
  })

  test('off → asked once on the tap → on for this device, and off again', async ({ page }) => {
    const ida = await signUpMember('Ida Schalter')
    await openSettings(page, ida, {})
    await expect(row(page)).toHaveAttribute('data-state', 'off')
    expect((await pushSeen(page)).asked).toBe(0)
    await expect(page.getByTestId('settings.pushHint')).toHaveText(
      'Die Schalter gelten für alle Geräte, auf denen du Benachrichtigungen eingeschaltet hast.',
    )
    await shot(page, 'settings-off')

    await page.getByTestId('settings.pushEnable').click()
    await expect(row(page)).toHaveAttribute('data-state', 'on')
    await expect(page.getByTestId('settings.pushLine')).toHaveText('Benachrichtigungen sind an.')
    const seen = await pushSeen(page)
    expect(seen.asked).toBe(1)
    expect((await devices(ida)).map((d) => d.endpoint)).toEqual([seen.endpoint])
    await shot(page, 'settings-on')

    await page.getByTestId('settings.pushDisable').click()
    await expect(row(page)).toHaveAttribute('data-state', 'off')
    expect(await devices(ida)).toEqual([])
    expect((await pushSeen(page)).unsubscribed).toBe(1)
  })

  test('a "no" in the browser: blocked, with how to allow it again', async ({ page }) => {
    const ida = await signUpMember('Ida Nein')
    await openSettings(page, ida, { answer: 'denied' })
    await page.getByTestId('settings.pushEnable').click()
    await expect(row(page)).toHaveAttribute('data-state', 'blocked')
    await expect(page.getByTestId('settings.pushLine')).toHaveText(
      'Benachrichtigungen sind für Bookretreats in den Einstellungen ausgeschaltet.',
    )
    await expect(page.getByTestId('settings.pushHow')).toHaveText(
      'Erlauben kannst du sie wieder in den Einstellungen deines iPhones unter „Mitteilungen“ › „Bookretreats“.',
    )
    expect(await devices(ida)).toEqual([])
    await shot(page, 'settings-blocked')
  })

  test('signing out takes this device’s subscription along', async ({ page }) => {
    const ida = await signUpMember('Ida Abmelden')
    await openSettings(page, ida, {})
    await page.getByTestId('settings.pushEnable').click()
    await expect(row(page)).toHaveAttribute('data-state', 'on')
    expect(await devices(ida)).toHaveLength(1)

    await page.getByTestId('settings.signOut').click()
    await expect(page).toHaveURL(/\/sign-in$/)
    await expect.poll(() => devices(ida)).toEqual([])
    expect((await pushSeen(page)).unsubscribed).toBe(1)
  })
})

// --------------------------------------------------------------- the prompt

test.describe('the one prompt in the Inbox', () => {
  test('not before anything happened; after her first message, once; "Nicht jetzt" is for good', async ({ page }) => {
    const ida = await member('Ida Erstnachricht')
    const mona = await member('Mona Gegenüber')
    const conversation = await connectMembers(mona, ida)
    await stubPush(page, {})
    await signInWithSession(page, ida)

    // A first launch: no card.
    await page.goto('/inbox')
    await expect(page.getByTestId('inbox.content')).toBeVisible()
    await expect(page.getByTestId('inbox.pushPrompt')).toHaveCount(0)

    await page.goto(`/inbox/${conversation}`)
    await page.getByTestId('chat.input').fill('Hallo Mona, schön dich hier zu sehen.')
    await page.getByTestId('chat.send').click()
    await expect(page.getByTestId('chat.thread')).toContainText('Hallo Mona')
    await expect.poll(() => sql('select 1 from public.messages where conversation_id = $1 and sender_id = $2', [conversation, ida.id])).toHaveLength(1)

    await page.getByTestId('chat.back').click()
    await expect(page).toHaveURL(/\/inbox$/)
    const card = page.getByTestId('inbox.pushPrompt')
    await expect(card).toBeVisible()
    await expect(card).toContainText('Benachrichtigungen einschalten?')
    await expect(card).toContainText('Dann erfährst du gleich, wenn dir jemand antwortet, auch wenn die App zu ist.')
    expect((await pushSeen(page)).asked).toBe(0)
    await shot(page, 'inbox-prompt')

    await page.getByTestId('inbox.pushPromptDismiss').click()
    await expect(card).toHaveCount(0)
    await page.reload()
    await expect(page.getByTestId('inbox.content')).toBeVisible()
    await expect(page.getByTestId('inbox.pushPrompt')).toHaveCount(0)
    expect(await devices(ida)).toEqual([])
  })

  test('after her first request, and switching on from the card', async ({ page }) => {
    const ida = await member('Ida Erstanfrage')
    const lena = await member('Lena Angefragt')
    await stubPush(page, {})
    await signInWithSession(page, ida)

    await page.goto(`/inbox?mitglied=${lena.id}`)
    await page.getByTestId('member.connect').click()
    await expect(page.getByTestId('member.actions')).toHaveAttribute('data-state', 'requested')
    await expect.poll(() => sql('select 1 from public.connections where requester_id = $1', [ida.id])).toHaveLength(1)

    await page.goto('/inbox')
    const card = page.getByTestId('inbox.pushPrompt')
    await expect(card).toBeVisible()
    await page.getByTestId('inbox.pushPromptEnable').click()
    await expect(card).toHaveCount(0)
    expect((await pushSeen(page)).asked).toBe(1)
    expect(await devices(ida)).toHaveLength(1)

    await page.goto('/profil/einstellungen')
    await expect(row(page)).toHaveAttribute('data-state', 'on')
  })

  test('never where push cannot work (an iPhone in Safari)', async ({ page }) => {
    const ida = await member('Ida Nurbrowser')
    const mona = await member('Mona Zweite')
    const conversation = await connectMembers(mona, ida)
    await stubPush(page, { supported: false, standalone: false })
    await signInWithSession(page, ida)
    await page.goto(`/inbox/${conversation}`)
    await page.getByTestId('chat.input').fill('Hallo')
    await page.getByTestId('chat.send').click()
    await expect.poll(() => sql('select 1 from public.messages where conversation_id = $1 and sender_id = $2', [conversation, ida.id])).toHaveLength(1)
    await page.getByTestId('chat.back').click()
    await expect(page.getByTestId('inbox.content')).toBeVisible()
    await expect(page.getByTestId('inbox.pushPrompt')).toHaveCount(0)
  })
})

// ---------------------------------------------------------- end of sign-up

test.describe('the offer on the done screen', () => {
  async function openDone(page: Page, m: Member, stub: PushStub) {
    await stubPush(page, stub)
    await signInWithSession(page, m)
    await page.goto('/profil/assistent/done')
    await expect(page.getByTestId('wizardDone.title')).toBeVisible()
  }

  test('one tap switches it on, and the Inbox never asks again', async ({ page }) => {
    const ida = await member('Ida Fertig')
    await openDone(page, ida, {})
    const card = page.getByTestId('wizardDone.push')
    await expect(card).toBeVisible()
    await expect(card).toContainText('Nichts verpassen')
    await expect(card).toContainText('Erfahre gleich, wenn dir jemand schreibt oder sich mit dir verbinden möchte, auch wenn die App zu ist.')
    await expect(page.getByTestId('wizardDone.pushLater')).toHaveText('Später')
    expect((await pushSeen(page)).asked).toBe(0)
    await shot(page, 'done-offer')

    await page.getByTestId('wizardDone.pushEnable').click()
    await expect(card).toHaveCount(0)
    expect((await pushSeen(page)).asked).toBe(1)
    expect(await devices(ida)).toHaveLength(1)
    await shot(page, 'done-on')

    await page.goto('/profil/einstellungen')
    await expect(row(page)).toHaveAttribute('data-state', 'on')
  })

  test('"Später" puts it away for good, the Inbox card included', async ({ page }) => {
    const ida = await member('Ida Später')
    const lena = await member('Lena Später')
    await openDone(page, ida, {})
    await page.getByTestId('wizardDone.pushLater').click()
    await expect(page.getByTestId('wizardDone.push')).toHaveCount(0)
    expect((await pushSeen(page)).asked).toBe(0)
    expect(await devices(ida)).toEqual([])

    await page.goto('/profil/assistent/done')
    await expect(page.getByTestId('wizardDone.title')).toBeVisible()
    await expect(page.getByTestId('wizardDone.push')).toHaveCount(0)

    // Her first request later on: no Inbox card either.
    await page.goto(`/inbox?mitglied=${lena.id}`)
    await page.getByTestId('member.connect').click()
    await expect(page.getByTestId('member.actions')).toHaveAttribute('data-state', 'requested')
    await expect.poll(() => sql('select 1 from public.connections where requester_id = $1', [ida.id])).toHaveLength(1)
    await page.goto('/inbox')
    await expect(page.getByTestId('inbox.content')).toBeVisible()
    await expect(page.getByTestId('inbox.pushPrompt')).toHaveCount(0)
  })

  test('on an iPhone in Safari: the install line, no button', async ({ page }) => {
    const ida = await member('Ida Fertig Safari')
    await openDone(page, ida, { supported: false, standalone: false })
    const line = page.getByTestId('wizardDone.pushInstall')
    await expect(line).toHaveText('Auf dem iPhone geht das nur in der App vom Home-Bildschirm.')
    await expect(page.getByTestId('wizardDone.push')).toHaveCount(0)
    await expect(page.getByTestId('wizardDone.pushEnable')).toHaveCount(0)
    await shot(page, 'done-install')
  })

  test('blocked: nothing', async ({ page }) => {
    const ida = await member('Ida Fertig Blockiert')
    await openDone(page, ida, { permission: 'denied' })
    await expect(page.getByTestId('wizardDone.toMap')).toBeVisible()
    await expect(page.getByTestId('wizardDone.push')).toHaveCount(0)
    await expect(page.getByTestId('wizardDone.pushInstall')).toHaveCount(0)
  })

  test('a browser without push: nothing', async ({ page }) => {
    const ida = await member('Ida Fertig Alt')
    await openDone(page, ida, { supported: false, standalone: true })
    await expect(page.getByTestId('wizardDone.toMap')).toBeVisible()
    await expect(page.getByTestId('wizardDone.push')).toHaveCount(0)
    await expect(page.getByTestId('wizardDone.pushInstall')).toHaveCount(0)
  })

  test('already on: nothing', async ({ page }) => {
    const ida = await member('Ida Fertig Schon An')
    await openSettings(page, ida, {})
    await page.getByTestId('settings.pushEnable').click()
    await expect(row(page)).toHaveAttribute('data-state', 'on')
    await page.goto('/profil/assistent/done')
    await expect(page.getByTestId('wizardDone.toMap')).toBeVisible()
    await expect(page.getByTestId('wizardDone.push')).toHaveCount(0)
  })
})
