import { expect, test, type Page } from '@playwright/test'
import { createConnections } from '../app/data/connections'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { mailCount, readMailedCode, sleep, sql } from '../tests/support/stack'

/**
 * The profile sheet and the connect request on a phone (#12, #14). The sheet is
 * opened the way the map opens it: by navigating to `?mitglied=<id>`. The seed's
 * accounts (Dev with Johanna, Clara) show a state as it is; changes are made with
 * members of the test's own, so the seed stays as it was (the one flow that
 * answers Johanna's request puts it back).
 *
 * Four journeys: the sheet opens from the query and closes with it; a finger takes
 * it between medium, large and closed; Verbinden → Angefragt → withdrawn; Annehmen
 * → Nachricht. Sparks, Reduce Motion, the footer's physics and the refusals are
 * not here: motion is looked at, and the refusals are rules
 * (tests/connection-rules.test.ts, tests/connections.test.ts).
 */

const DEV = 'dev@trappist.local'

/** A seeded member's id, read over SQL: ids are random per reset. */
async function idOf(email: string): Promise<string> {
  const [row] = await sql<{ id: string }>('select id from auth.users where email = $1', [email])
  if (!row) throw new Error(`No account for ${email}`)
  return row.id
}

/** Signs `email` in through the form, reading the code of the mail that this sign-in sends. */
async function signInAs(page: Page, email: string) {
  // The dev server's Nuxt DevTools bar sits over the bottom of the screen, where the action area is.
  await page.addInitScript(() => {
    addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style')
      style.textContent = '#nuxt-devtools-container { display: none !important; }'
      document.head.append(style)
    })
  })
  const before = await mailCount(email)
  await page.goto('/')
  await page.getByTestId('signIn.email').fill(email)
  await page.getByTestId('signIn.submit').click()
  await expect(page).toHaveURL(/\/verify$/)
  // The latest mail is the previous sign-in's until the new one lands.
  for (let i = 0; i < 50 && (await mailCount(email)) === before; i++) await sleep(200)
  await page.getByTestId('verify.code').fill(await readMailedCode(email))
  await expect(page).not.toHaveURL(/\/(verify|sign-in|sign-up)$/)
  // Tab shell and her own profile are there: the sheet can be told from her own id.
  await expect(page.getByTestId('tabs.bar')).toBeVisible()
}

/** Opens the sheet of `id` the way the map does and waits for the member to be shown. */
async function openSheet(page: Page, id: string, name?: string) {
  await page.goto(`/karte?mitglied=${id}`)
  await expect(page.getByTestId('member.sheet')).toBeVisible()
  if (name) await expect(page.getByTestId('member.name')).toHaveText(name)
  await expect(page.getByTestId('member.actions')).toHaveAttribute('data-state', /^(none|requested|incoming|connected)$/)
  // Let the settle finish: a drag needs the sheet to stand still.
  await page.waitForTimeout(600)
}

/** A finger on the grabber, moving `dy` px (negative = up) at about a human pace. */
async function dragGrabber(page: Page, dy: number, { steps = 14, pause = 16 } = {}) {
  const box = (await page.getByTestId('member.grabber').boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + Math.min(box.height / 2, 40)
  await page.mouse.move(x, y)
  await page.mouse.down()
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(x, y + (dy * i) / steps)
    await page.waitForTimeout(pause)
  }
  await page.mouse.up()
}

const actions = (page: Page) => page.getByTestId('member.actions')

/** A complete member of the test's own. */
async function fresh(name: string): Promise<Member> {
  const member = await signUpMember(name)
  await completeMember(member, {
    hate: [{ title: 'Der Alchimist', author: 'Paulo Coelho' }],
    bio: 'Ich lese im Zug und vergesse die Haltestelle.',
  })
  return member
}

// -------------------------------------------------------------------- sheet

test('the sheet opens from ?mitglied= with her tiles, never a phone number, and closes with the query', async ({ page }) => {
  await signInAs(page, DEV)
  const clara = await idOf('clara@trappist.local')

  await page.goto(`/karte?mitglied=${clara}`)
  const sheet = page.getByTestId('member.sheet')
  await expect(sheet).toBeVisible()

  // Skeleton first or content at once; either way the member arrives.
  await expect(page.getByTestId('member.name')).toHaveText('Clara Weber')
  // Her exact age, as the database counts it: it moves with the calendar, so it is read, not written down.
  const [{ age }] = await sql<{ age: number }>(
    'select extract(year from age(birth_date))::int as age from public.profiles where id = $1',
    [clara],
  )
  await expect(page.getByTestId('member.meta')).toHaveText(`${age} · Hamburg`)
  await expect(page.getByTestId('profile.initials')).toHaveText('CW')

  // The same head and body as Mein Profil: her words, the facts, her books on one shelf, Nicht meins;
  // and what the two share (`shared_with()`), which her own profile never shows.
  await expect(page.getByTestId('profile.about')).toContainText('Lese am liebsten an der Elbe')
  await expect(page.getByTestId('profile.weekends')).toContainText('Meeresrauschen und Marguerite Duras')
  await expect(page.getByTestId('profile.genres')).toContainText('Literarische Fiktion')
  await expect(page.getByTestId('profile.books')).toContainText('Middlemarch')
  await expect(page.getByTestId('profile.hate')).toContainText('Ulysses')
  await expect(page.getByTestId('profile.shared')).toContainText('Was euch verbindet')

  // Opens at medium; nothing of her account or a phone number is in it.
  await expect(sheet).toHaveAttribute('data-detent', 'medium')
  const text = (await sheet.innerText()).toLowerCase()
  for (const word of ['telefon', 'nummer', 'tel:']) expect(text).not.toContain(word)
  expect(await sheet.locator('a[href^="tel:"]').count()).toBe(0)

  // Esc closes it and takes the query away; the tab behind is still Karte.
  await page.keyboard.press('Escape')
  await expect(page).not.toHaveURL(/mitglied/)
  await expect(page).toHaveURL(/\/karte$/)
  await expect(sheet).toHaveCount(0)
})

test('a finger takes the sheet up to large, down to medium and away; the back button closes it as well', async ({ page }) => {
  await signInAs(page, DEV)
  const clara = await idOf('clara@trappist.local')
  await openSheet(page, clara, 'Clara Weber')
  const sheet = page.getByTestId('member.sheet')
  await expect(sheet).toHaveAttribute('data-detent', 'medium')

  // Up: the large detent.
  await dragGrabber(page, -360)
  await expect(sheet).toHaveAttribute('data-detent', 'large')
  await sleep(700)

  // Down by the height between the detents: back at medium.
  await dragGrabber(page, 330)
  await expect(sheet).toHaveAttribute('data-detent', 'medium')
  await sleep(700)

  // A short slow drag below medium springs back; a flick down is a dismissal.
  await dragGrabber(page, 40, { steps: 20, pause: 30 })
  await sleep(700)
  await expect(sheet).toHaveAttribute('data-detent', 'medium')
  await expect(page.getByTestId('member.name')).toBeVisible()
  await dragGrabber(page, 250, { steps: 5, pause: 8 })
  await expect(page).not.toHaveURL(/mitglied/)
  await expect(sheet).toHaveCount(0)

  // The back button: with the query pushed as an entry (the Inbox does that), going back closes it.
  await page.evaluate((id) => history.pushState({}, '', `/karte?mitglied=${id}`), clara)
  await page.goBack()
  await page.goForward()
  await expect(sheet).toBeVisible()
  await page.goBack()
  await expect(page).not.toHaveURL(/mitglied/)
  await expect(sheet).toHaveCount(0)
})

// ------------------------------------------------------------------ connect

test('Verbinden → Angefragt → "Behalten" → withdrawn → Verbinden', async ({ page }) => {
  const [ida, berit] = [await fresh('Ida Anfragerin'), await fresh('Berit Adressatin')]
  await signInAs(page, ida.email)
  await openSheet(page, berit.id, 'Berit Adressatin')
  await expect(actions(page)).toHaveAttribute('data-state', 'none')

  await page.getByTestId('member.connect').click()
  await expect(actions(page)).toHaveAttribute('data-state', 'requested')
  await expect(page.getByTestId('member.requestedButton')).toBeVisible()

  // It is on the server: berit sees it as incoming.
  const hers = createConnections(berit.client)
  await expect.poll(async () => (await hers.state(ida.id)).data?.state).toBe('incoming')

  // First tap asks, "Behalten" keeps the request.
  await page.getByTestId('member.requestedButton').click()
  await expect(actions(page)).toHaveAttribute('data-state', 'withdraw')
  await expect(page.getByTestId('member.withdrawAsk')).toHaveText('Anfrage zurückziehen?')
  await page.getByTestId('member.withdrawKeep').click()
  await expect(actions(page)).toHaveAttribute('data-state', 'requested')

  // Second time: withdrawn.
  await page.getByTestId('member.requestedButton').click()
  await page.getByTestId('member.withdrawConfirm').click()
  await expect(actions(page)).toHaveAttribute('data-state', 'none')
  await expect(page.getByTestId('member.connect')).toBeVisible()
  await expect.poll(async () => (await hers.state(ida.id)).data?.state).toBe('none')
})

test('Annehmen on a request she got → Nachricht (and the seed is put back)', async ({ page }) => {
  await signInAs(page, DEV)
  const johanna = await idOf('johanna@trappist.local')
  const dev = await idOf(DEV)
  try {
    await openSheet(page, johanna, 'Johanna Krüger')
    await expect(actions(page)).toHaveAttribute('data-state', 'incoming')
    await expect(page.getByTestId('member.accept')).toHaveText('Annehmen')
    await expect(page.getByTestId('member.decline')).toHaveText('Ablehnen')

    await page.getByTestId('member.accept').click()
    await expect(actions(page)).toHaveAttribute('data-state', 'connected')
    await expect(page.getByTestId('member.message')).toBeVisible()

    // Really connected: a fresh read says so too.
    await page.reload()
    await expect(page.getByTestId('member.name')).toHaveText('Johanna Krüger')
    await expect(actions(page)).toHaveAttribute('data-state', 'connected')
  } finally {
    await sql(
      `update public.connections set status = 'pending', responded_at = null
        where requester_id = $1 and addressee_id = $2`,
      [johanna, dev],
    )
  }
})
