import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { connectMembers } from '../tests/support/conversation'
import { completeMember, signUpMember } from '../tests/support/member'
import { sql } from '../tests/support/stack'
import { signInWithSession } from './support/session'
import { ACCESSORY, KEYBOARD_HEIGHT, dragOn, setKeyboard, simulateKeyboard } from './support/keyboard'
import { stubGeoapify } from './support/wizard'

/**
 * The on-screen keyboard on an iPhone (r8): the chat's composer and Profil bearbeiten's Wohnort sheet, on a
 * 390 × 844 screen with a simulated keyboard (`e2e/support/keyboard.ts`: the visual viewport shrinks, the
 * layout viewport does not, as on iOS). What it checks is the layout, not the keyboard: a drag on the thread
 * closes it, the chips fold while the field has it, the thread ends behind the composer, the city answers
 * stand clear of iOS 26's form accessory bar. What only a phone can say is listed in docs/parity.md.
 *
 * `R8_SHOTS=<dir>` writes screenshots of the states, Papier and Blau, with the keyboard and the accessory bar
 * drawn over the page (they are painted for the picture alone).
 */

test.use({ viewport: { width: 390, height: 844 } })

const SHOTS = process.env.R8_SHOTS

async function shot(page: Page, name: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.screenshot({ path: join(SHOTS, `${name}.png`) })
}

async function theme(page: Page, name: 'papier' | 'blau') {
  await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), name)
}

/** A member, signed in, with her pair of the fixtures: the other side, and their conversation. */
async function chatWith(page: Page) {
  const [ida, berit] = await Promise.all([signUpMember('Ida Schreiberin'), signUpMember('Berit Leserin')])
  await Promise.all([completeMember(ida), completeMember(berit)])
  const conversation = await connectMembers(ida, berit)
  await sql(
    `insert into public.messages (conversation_id, sender_id, kind, body, client_id, created_at)
     select $1, case when n % 3 = 0 then $3::uuid else $2::uuid end, 'text', 'Nachricht ' || n, gen_random_uuid(),
            now() - interval '2 days' + n * interval '1 minute'
       from generate_series(1, 24) as n`,
    [conversation, ida.id, berit.id],
  )
  await signInWithSession(page, ida)
  return conversation
}

const box = async (page: Page, testid: string) => (await page.getByTestId(testid).boundingBox())!

test('chat: a drag on the thread closes the keyboard, the chips fold while typing, the thread ends behind the composer', async ({
  page,
}) => {
  await simulateKeyboard(page, { draw: Boolean(SHOTS) })
  const conversation = await chatWith(page)
  await page.goto(`/friends/${conversation}`)
  await expect(page.getByTestId('chat.screen')).toHaveAttribute('data-status', 'ready')
  const actions = page.getByTestId('chat.actions')
  const input = page.getByTestId('chat.input')

  // Resting: the chips stand over the capsule.
  await expect(actions).not.toHaveAttribute('data-folded', /.*/)
  await expect(page.getByTestId('chat.photo')).toBeVisible()
  const restingList = await box(page, 'chat.list')
  await theme(page, 'papier')
  await shot(page, 'chat-1-resting-papier')

  // The field takes the keyboard: the chips fold, the capsule stands on the keyboard alone.
  await input.click()
  await setKeyboard(page, KEYBOARD_HEIGHT)
  await expect(actions).toHaveAttribute('data-folded', 'true')
  await expect(page.getByTestId('chat.photo')).toBeHidden()
  await expect(page.getByTestId('chat.screen')).toHaveAttribute('data-keyboard', 'true')
  await page.waitForTimeout(400)
  const capsule = await box(page, 'chat.composer')
  const folded = await box(page, 'chat.floor')
  expect(capsule.y + capsule.height).toBeLessThanOrEqual(844 - KEYBOARD_HEIGHT)
  // The opaque floor reaches from the keyboard up over the whole composer, nothing of the thread between.
  expect(folded.y).toBeLessThanOrEqual(capsule.y)
  expect(folded.y + folded.height).toBeGreaterThanOrEqual(844 - KEYBOARD_HEIGHT - 1)
  await input.fill('Ich schreibe gerade')
  await theme(page, 'papier')
  await shot(page, 'chat-2-typing-papier')
  await theme(page, 'blau')
  await shot(page, 'chat-2-typing-blau')

  // Her own new message scrolls the thread by itself: the keyboard stays.
  await page.getByTestId('chat.send').click()
  await expect(page.getByTestId('chat.message').filter({ hasText: 'Ich schreibe gerade' })).toBeVisible()
  await expect(input).toBeFocused()
  // A tap on the thread, or a finger that only wobbles, is no drag.
  await dragOn(page, '[data-testid="chat.list"]', 4)
  await expect(input).toBeFocused()

  // A drag on the thread closes it, and the chips come back.
  await dragOn(page, '[data-testid="chat.list"]', 120)
  await expect(input).not.toBeFocused()
  await setKeyboard(page, 0)
  await expect(actions).not.toHaveAttribute('data-folded', /.*/)
  await expect(page.getByTestId('chat.photo')).toBeVisible()
  await expect.poll(async () => (await box(page, 'chat.list')).height).toBe(restingList.height)

  // A wheel does the same (a trackpad, a mouse): the field first, then the wheel.
  await input.click()
  await setKeyboard(page, KEYBOARD_HEIGHT)
  await expect(input).toBeFocused()
  // Mobile WebKit has no mouse wheel: the event is sent by hand.
  await page.evaluate(() =>
    document.querySelector('[data-testid="chat.list"]')!.dispatchEvent(new WheelEvent('wheel', { deltaY: -200, bubbles: true })),
  )
  await expect(input).not.toBeFocused()
  await setKeyboard(page, 0)
})

test('Wohnort sheet: the answers stand under the field, clear of the form accessory bar', async ({ page }) => {
  await simulateKeyboard(page, { draw: Boolean(SHOTS) })
  const member = await signUpMember('Lena Sommer')
  await completeMember(member)
  await signInWithSession(page, member)
  await stubGeoapify(page, {
    extra: ['Freiburg-Haslach', 'Freiburg-Zähringen', 'Freiburg-Littenweiler', 'Freiburgstraße', 'Freibad Süd'].map((city) => ({
      city,
      county: 'Freiburg im Breisgau',
      state: 'Baden-Württemberg',
      country_code: 'de',
      result_type: 'city',
      lat: 47.99,
      lon: 7.85,
    })),
  })
  await page.goto('/profil/bearbeiten')
  await page.getByTestId('profileEdit.city').click()
  const city = page.getByTestId('wizardAbout.city')
  await city.click()
  await expect(city).toBeFocused()
  await setKeyboard(page, KEYBOARD_HEIGHT)
  await page.waitForTimeout(500)
  await city.fill('')
  await city.pressSequentially('Freib')
  await expect(page.getByTestId('wizardAbout.cityResult')).toHaveCount(8)
  await page.waitForTimeout(600)

  const free = 844 - KEYBOARD_HEIGHT - ACCESSORY
  const sheet = await box(page, 'profileEdit.sheet')
  const field = await box(page, 'wizardAbout.city')
  const first = page.getByTestId('wizardAbout.cityResult').first()
  // The sheet stands on the keyboard and does not run off the top of the screen.
  expect(sheet.y).toBeGreaterThanOrEqual(0)
  expect(sheet.y + sheet.height).toBeGreaterThanOrEqual(844 - KEYBOARD_HEIGHT - 1)
  // The answers open straight under the input (the list is top-anchored) and the first one is in view above the pill.
  const firstBox = (await first.boundingBox())!
  expect(firstBox.y).toBeGreaterThanOrEqual(field.y + field.height)
  expect(firstBox.y - (field.y + field.height)).toBeLessThan(60)
  expect(firstBox.y + firstBox.height).toBeLessThanOrEqual(free)
  await theme(page, 'papier')
  await shot(page, 'wohnort-1-answers-papier')
  await theme(page, 'blau')
  await shot(page, 'wohnort-1-answers-blau')

  // The last answer scrolls clear of the accessory bar: nothing that matters in the bottom 70 pt.
  await page.getByTestId('wizardAbout.cityResult').last().scrollIntoViewIfNeeded()
  await page.getByTestId('profileEdit.sheet').locator('[data-sheet-body]').evaluate((el) => (el.scrollTop = el.scrollHeight))
  const last = (await page.getByTestId('wizardAbout.cityResult').last().boundingBox())!
  expect(last.y + last.height).toBeLessThanOrEqual(free)
  await theme(page, 'papier')
  await shot(page, 'wohnort-2-scrolled-papier')
  await theme(page, 'blau')
  await shot(page, 'wohnort-2-scrolled-blau')

  // Abbrechen takes the first tap, though the list closes as the field loses the focus.
  // Name: a short sheet keeps its field and its action above the pill too.
  await page.getByTestId('profileEdit.sheet.cancel').click()
  await setKeyboard(page, 0)
  await expect(page.getByTestId('profileEdit.sheet')).toBeHidden()
  await page.getByTestId('profileEdit.name').click()
  await setKeyboard(page, KEYBOARD_HEIGHT)
  await page.waitForTimeout(600)
  const name = await box(page, 'profileEdit.sheet.name')
  expect(name.y + name.height).toBeLessThanOrEqual(free)
  await theme(page, 'papier')
  await shot(page, 'name-1-papier')
  await theme(page, 'blau')
  await shot(page, 'name-1-blau')
})
