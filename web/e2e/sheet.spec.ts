import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { createConnections } from '../app/data/connections'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { mailCount, readMailedCode, sleep, sql } from '../tests/support/stack'

/**
 * The profile sheet and the connect request on a phone (#12, #14). The sheet is
 * opened the way the map will open it: by navigating to `?mitglied=<id>`. The
 * seed's accounts (Dev with Katharina, Johanna, Anna, Greta) show every state
 * as it is; changes are made with members of the test's own, so the seed stays
 * as it was (the one flow that answers Johanna's request puts it back).
 *
 * With `SHEET_SHOTS=<dir>` the flows also leave screenshots there.
 */

const SHOTS = process.env.SHEET_SHOTS
/** With `FOOTER_SHOTS=<dir>` the footer flows leave frames of the drag there. */
const FOOTER_SHOTS = process.env.FOOTER_SHOTS

async function shotFooter(page: Page, name: string) {
  if (FOOTER_SHOTS) await page.screenshot({ path: `${FOOTER_SHOTS}/${name}.png` })
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return
  // Let the last crossfade and the settle finish: a screenshot is a still.
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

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

async function signedInContext(browser: Browser, email: string): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, ...test.info().project.use })
  const page = await context.newPage()
  await signInAs(page, email)
  return { context, page }
}

/** Opens the sheet of `id` the way the map does and waits for the member to be shown. */
async function openSheet(page: Page, id: string, name?: string) {
  await page.goto(`/karte?mitglied=${id}`)
  await expect(page.getByTestId('member.sheet')).toBeVisible()
  if (name) await expect(page.getByTestId('member.name')).toHaveText(name)
  await expect(page.getByTestId('member.actions')).toHaveAttribute('data-state', /^(none|requested|incoming|connected)$/)
  // Let the settle finish: a drag or a screenshot needs the sheet to stand still.
  await page.waitForTimeout(600)
}

/** A finger on the grabber, moving `dy` px (negative = up) at about a human pace. */
async function dragGrabber(page: Page, dy: number, options: { steps?: number; pause?: number } = {}) {
  await dragFrom(page, 'member.grabber', dy, options)
}

/** A finger on the middle of `testId`, moving `dy` px (negative = up). */
async function dragFrom(page: Page, testId: string, dy: number, { steps = 14, pause = 16 } = {}) {
  const box = (await page.getByTestId(testId).boundingBox())!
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

/** A complete member of the test's own, with something to read in every tile. */
async function fresh(name: string): Promise<Member> {
  const member = await signUpMember(name)
  await completeMember(member, {
    hate: [{ title: 'Der Alchimist', author: 'Paulo Coelho' }],
    bio: 'Ich lese im Zug und vergesse die Haltestelle.',
  })
  return member
}

// -------------------------------------------------------------------- sheet

test.describe('the profile sheet', () => {
  test('opens from ?mitglied= with the Kacheln, never a phone number, and closes with the query', async ({ page }) => {
    await signInAs(page, DEV)
    const clara = await idOf('clara@trappist.local')

    await page.goto(`/karte?mitglied=${clara}`)
    const sheet = page.getByTestId('member.sheet')
    await expect(sheet).toBeVisible()

    // Skeleton first or content at once; either way the member arrives.
    await expect(page.getByTestId('member.name')).toHaveText('Clara Weber')
    const age = new Date().getFullYear() - 1995
    await expect(page.getByTestId('member.meta')).toHaveText(`${age} · Hamburg`)
    await expect(page.getByTestId('profile.initials')).toHaveText('CW')

    // The same body as Mein Profil, in tiles.
    await expect(page.getByTestId('profile.weekends')).toContainText('Meeresrauschen und Marguerite Duras')
    await expect(page.getByTestId('profile.weekendCount')).toHaveText('2')
    await expect(page.getByTestId('profile.genres')).toContainText('Literarische Fiktion')
    await expect(page.getByTestId('profile.hate')).toContainText('Ulysses')
    await expect(page.getByTestId('profile.top')).toContainText('Middlemarch')
    await expect(page.getByTestId('profile.about')).toContainText('Lese am liebsten an der Elbe')

    // Opens at medium; nothing of her account or a phone number is in it.
    await expect(sheet).toHaveAttribute('data-detent', 'medium')
    const text = (await sheet.innerText()).toLowerCase()
    for (const word of ['telefon', 'nummer', 'tel:']) expect(text).not.toContain(word)
    expect(await sheet.locator('a[href^="tel:"]').count()).toBe(0)
    await shot(page, '01-sheet-medium')

    // Esc closes it and takes the query away; the tab behind is still Karte.
    await page.keyboard.press('Escape')
    await expect(page).not.toHaveURL(/mitglied/)
    await expect(page).toHaveURL(/\/karte$/)
    await expect(sheet).toHaveCount(0)
  })

  test('at medium shows the head over the footer and no tile; at large the tiles, the last one clear of the footer', async ({ page }) => {
    await signInAs(page, DEV)
    await openSheet(page, await idOf('greta@trappist.local'), 'Greta Hansen')
    const sheet = page.getByTestId('member.sheet')
    await expect(sheet).toHaveAttribute('data-detent', 'medium')
    await expect(page.getByTestId('member.name')).toBeVisible()
    await expect(page.getByTestId('member.meta')).toBeVisible()
    // Whatever the state between them (other flows may change it), its button is there.
    await expect(actions(page).locator('.member-layer[data-active] button').first()).toBeVisible()

    // The footer stands on the screen's floor; the head ends where it begins, and the first tile,
    // right under the head, starts at or below the footer's top: not even its edge peeks out.
    const viewport = page.viewportSize()!
    const head = (await page.getByTestId('member.head').boundingBox())!
    const footer = (await actions(page).boundingBox())!
    const tile = page.getByTestId('profile.weekends')
    expect(Math.abs(footer.y + footer.height - viewport.height)).toBeLessThanOrEqual(1)
    expect(Math.abs(head.y + head.height - footer.y)).toBeLessThanOrEqual(1)
    expect((await tile.boundingBox())!.y).toBeGreaterThanOrEqual(footer.y - 0.5)
    // The grabber row is the sheet's top edge on screen: grabber, head and footer are all of it.
    const grabberRow = (await page.getByTestId('member.grabber').locator('..').boundingBox())!
    expect(Math.abs(viewport.height - grabberRow.y - (grabberRow.height + head.height + footer.height))).toBeLessThanOrEqual(2)

    // A tap on the grabber: large; the tiles have come up from behind the footer, which has not moved.
    await page.getByTestId('member.grabber').click()
    await expect(sheet).toHaveAttribute('data-detent', 'large')
    await sleep(600)
    expect(Math.abs((await actions(page).boundingBox())!.y - footer.y)).toBeLessThanOrEqual(1)
    const tileBox = (await tile.boundingBox())!
    expect(tileBox.y + tileBox.height).toBeLessThanOrEqual(footer.y)
    await expect(page.getByTestId('profile.genres')).toBeInViewport()

    // Scrolled to its end, the last tile stands fully above the footer.
    await page.getByTestId('member.scroll').evaluate((el) => el.scrollTo({ top: el.scrollHeight }))
    const last = page.getByTestId('member.body').locator('[data-testid^="profile."]').last()
    await expect.poll(async () => {
      const box = (await last.boundingBox())!
      return box.y + box.height <= footer.y && box.y >= 0
    }).toBe(true)
    await page.getByTestId('member.scroll').evaluate((el) => el.scrollTo({ top: 0 }))

    // And back down with another tap.
    await page.getByTestId('member.grabber').click()
    await expect(sheet).toHaveAttribute('data-detent', 'medium')
    await sleep(600)
    expect((await tile.boundingBox())!.y).toBeGreaterThanOrEqual(footer.y - 0.5)
  })

  // The owner: "swiping up should look like I pull the sheet upwards, and the cards are pulled up from behind
  // the footer". The footer stands still at every step of a slow drag, up and back down; the head follows the finger.
  test('the footer stays put while the sheet is dragged slowly up under it and back down', async ({ page }) => {
    await signInAs(page, DEV)
    await openSheet(page, await idOf('clara@trappist.local'), 'Clara Weber')
    const sheet = page.getByTestId('member.sheet')
    const footerY = (await actions(page).boundingBox())!.y
    const headY = async () => (await page.getByTestId('member.head').boundingBox())!.y
    const footerAt = async () => (await actions(page).boundingBox())!.y

    async function slowDrag(from: string, dy: number, name: string) {
      const box = (await page.getByTestId(from).boundingBox())!
      const x = box.x + box.width / 2
      const y = box.y + Math.min(box.height / 2, 40)
      await page.mouse.move(x, y)
      await page.mouse.down()
      const heads: number[] = []
      for (let i = 1; i <= 16; i++) {
        await page.mouse.move(x, y + (dy * i) / 16)
        await sleep(40)
        expect(Math.abs((await footerAt()) - footerY)).toBeLessThanOrEqual(1)
        heads.push(await headY())
        if (FOOTER_SHOTS && i % 3 === 0) await page.screenshot({ path: `${FOOTER_SHOTS}/${name}-${String(i).padStart(2, '0')}.png` })
      }
      await page.mouse.up()
      return heads
    }

    // Up: the head rises with the finger, step after step.
    const up = await slowDrag('member.grabber', -380, 'drag-up')
    for (let i = 1; i < up.length; i++) expect(up[i]!).toBeLessThan(up[i - 1]! + 0.5)
    expect(up[0]! - up.at(-1)!).toBeGreaterThan(250)
    await expect(sheet).toHaveAttribute('data-detent', 'large')
    // Settling to large, the footer still does not move.
    for (let i = 0; i < 8; i++) {
      expect(Math.abs((await footerAt()) - footerY)).toBeLessThanOrEqual(1)
      await sleep(50)
    }
    await shotFooter(page, 'large')

    // Down again, from the head, by the way between the detents: the cards go back behind the footer.
    // (Further down, towards closing, the footer goes down with the sheet.)
    const down = await slowDrag('member.head', (up[0]! - up.at(-1)!) * 0.9, 'drag-down')
    for (let i = 1; i < down.length; i++) expect(down[i]!).toBeGreaterThan(down[i - 1]! - 0.5)
    await expect(sheet).toHaveAttribute('data-detent', 'medium')
    await sleep(600)
    expect(Math.abs((await footerAt()) - footerY)).toBeLessThanOrEqual(1)
    await expect(page).toHaveURL(/mitglied=/)
  })

  test('opening and closing move the head and the footer together', async ({ page }) => {
    await signInAs(page, DEV)
    const clara = await idOf('clara@trappist.local')
    await openSheet(page, clara, 'Clara Weber')
    const sample = () =>
      page.evaluate(() => {
        const samples: { head: number; footer: number }[] = []
        ;(window as { __together?: typeof samples }).__together = samples
        const start = performance.now()
        const tick = () => {
          const head = document.querySelector('[data-testid="member.head"]')
          const footer = document.querySelector('[data-testid="member.actions"]')
          if (head && footer) samples.push({ head: head.getBoundingClientRect().bottom, footer: footer.getBoundingClientRect().top })
          if (performance.now() - start < 900) requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      })
    const read = () => page.evaluate(() => (window as { __together?: { head: number; footer: number }[] }).__together!)
    const together = (samples: { head: number; footer: number }[]) => {
      expect(samples.length).toBeGreaterThan(4)
      const gap = samples[0]!.footer - samples[0]!.head
      // 1.5 px: rAF samples under a loaded parallel run catch sub-pixel moments mid-frame.
      for (const s of samples) expect(Math.abs(s.footer - s.head - gap)).toBeLessThanOrEqual(1.5)
      // And they did move.
      expect(Math.max(...samples.map((s) => s.footer)) - Math.min(...samples.map((s) => s.footer))).toBeGreaterThan(50)
    }

    // Closing (Esc): both leave together.
    await sample()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('member.sheet')).toHaveCount(0)
    together(await read())

    // Opening (the URL comes back): both rise together.
    await page.evaluate((id) => history.pushState({}, '', `/karte?mitglied=${id}`), clara)
    await page.goBack()
    await sample()
    await page.goForward()
    await expect(page.getByTestId('member.name')).toHaveText('Clara Weber')
    await sleep(900)
    together(await read())

    // With FOOTER_SHOTS: closing and opening again, ten times slower (the motion tokens stretched), frame by frame.
    if (FOOTER_SHOTS) {
      await page.evaluate(() => {
        const root = document.documentElement.style
        root.setProperty('--duration-standard', '2800ms')
        root.setProperty('--duration-exit', '2000ms')
      })
      const frames = async (name: string, ms: number) => {
        const start = Date.now()
        for (let i = 0; Date.now() - start < ms; i++) {
          await page.screenshot({ path: `${FOOTER_SHOTS}/${name}-${String(i).padStart(2, '0')}.png` })
          await sleep(250)
        }
      }
      await page.keyboard.press('Escape')
      await frames('close', 2200)
      await page.evaluate((id) => history.pushState({}, '', `/karte?mitglied=${id}`), clara)
      await page.goBack()
      await page.goForward()
      await frames('open', 3000)
    }
  })

  test('is dragged up to large and flicked down to close, and the back button closes it as well', async ({ page }) => {
    await signInAs(page, DEV)
    const clara = await idOf('clara@trappist.local')
    await openSheet(page, clara, 'Clara Weber')
    const sheet = page.getByTestId('member.sheet')
    await expect(sheet).toHaveAttribute('data-detent', 'medium')

    // Up: the large detent.
    await dragGrabber(page, -360)
    await expect(sheet).toHaveAttribute('data-detent', 'large')
    await sleep(700)
    await shot(page, '02-sheet-large')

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

    // The back button: with the query pushed as an entry (the Inbox will do that), going back closes it.
    await page.evaluate((id) => history.pushState({}, '', `/karte?mitglied=${id}`), clara)
    await page.goBack()
    await page.goForward()
    await expect(sheet).toBeVisible()
    await page.goBack()
    await expect(page).not.toHaveURL(/mitglied/)
    await expect(sheet).toHaveCount(0)
  })

  // Like an iOS sheet: past a distance below medium it closes on release however slowly it was
  // dragged; a short drag springs back. Slow means 12 steps over about 600 ms.
  test('closes when dragged slowly far enough down, from the grabber or the head; a short drag springs back', async ({ page }) => {
    await signInAs(page, DEV)
    const clara = await idOf('clara@trappist.local')
    const sheet = page.getByTestId('member.sheet')
    const slow = { steps: 12, pause: 50 }
    for (let round = 0; round < 3; round++) {
      for (const from of ['member.grabber', 'member.head']) {
        await openSheet(page, clara, 'Clara Weber')
        const medium = (await page.getByTestId('member.grabber').locator('..').boundingBox())!
        const height = page.viewportSize()!.height - medium.y

        // A short drag: back at medium.
        await dragFrom(page, from, height * 0.15, slow)
        await sleep(500)
        await expect(sheet).toHaveAttribute('data-detent', 'medium')
        await expect(page).toHaveURL(/mitglied=/)
        expect(Math.abs((await page.getByTestId('member.grabber').locator('..').boundingBox())!.y - medium.y)).toBeLessThan(2)

        // Half its height: closed, the query gone.
        await dragFrom(page, from, height * 0.5, slow)
        await expect(page).not.toHaveURL(/mitglied/)
        await expect(sheet).toHaveCount(0)
      }
    }
  })

  test('from large a drag down goes to medium, from the content at its top; scrolled content scrolls first', async ({ page }) => {
    await signInAs(page, DEV)
    const sheet = page.getByTestId('member.sheet')
    for (let round = 0; round < 3; round++) {
      await openSheet(page, await idOf('clara@trappist.local'), 'Clara Weber')
      await page.getByTestId('member.grabber').click()
      await expect(sheet).toHaveAttribute('data-detent', 'large')
      await sleep(700)

      // The content scrolled down: a drag on it is the content's, the sheet stays.
      const scroll = page.getByTestId('member.scroll')
      await scroll.evaluate((el) => el.scrollTo({ top: 120 }))
      await expect(scroll).toHaveAttribute('data-vaul-no-drag', '')
      await dragFrom(page, 'profile.genres', 200, { steps: 12, pause: 50 })
      await sleep(500)
      await expect(sheet).toHaveAttribute('data-detent', 'large')

      // Back at its top, the same drag on the content takes the sheet down to medium.
      await scroll.evaluate((el) => el.scrollTo({ top: 0 }))
      await expect(scroll).not.toHaveAttribute('data-vaul-no-drag')
      await dragFrom(page, 'member.head', 200, { steps: 12, pause: 50 })
      await expect(sheet).toHaveAttribute('data-detent', 'medium')
      await expect(page).toHaveURL(/mitglied=/)
      await page.keyboard.press('Escape')
      await expect(sheet).toHaveCount(0)
    }
  })

  test('is a fade, not a slide, with Reduce Motion', async ({ browser }) => {
    const context = await browser.newContext({ ...test.info().project.use, reducedMotion: 'reduce' })
    const page = await context.newPage()
    try {
      await signInAs(page, DEV)
      await openSheet(page, await idOf('clara@trappist.local'), 'Clara Weber')
      const sheet = page.getByTestId('member.sheet')
      await expect(sheet).toBeVisible()
      // The transform is not animated; the opacity is.
      const transition = await sheet.evaluate((el) => getComputedStyle(el).transitionProperty)
      expect(transition).toContain('opacity')
      const transformDuration = await sheet.evaluate((el) => getComputedStyle(el).transitionDuration.split(', ').at(-1))
      expect(transformDuration).toBe('0s')
      await page.keyboard.press('Escape')
      await expect(sheet).toHaveCount(0)
    } finally {
      await context.close()
    }
  })

  test('sends her own id to Mein Profil, and shows a calm message for somebody who is not to be seen', async ({ page }) => {
    await signInAs(page, DEV)
    await page.goto(`/karte?mitglied=${await idOf(DEV)}`)
    await expect(page).toHaveURL(/\/profil$/)
    await expect(page.getByTestId('member.sheet')).toHaveCount(0)

    // Unknown, and not even an id: both read as nobody.
    for (const unknown of ['00000000-0000-4000-8000-000000000000', 'kein-mitglied']) {
      await page.goto(`/karte?mitglied=${unknown}`)
      await expect(page.getByTestId('member.unavailable')).toContainText('Dieses Profil ist gerade nicht zu sehen.')
      await expect(page.getByTestId('member.actions')).toHaveCount(0)
      await shot(page, `09-unavailable-${unknown.startsWith('0') ? 'unknown' : 'malformed'}`)
      await page.getByTestId('member.close').click()
      await expect(page).not.toHaveURL(/mitglied/)
      await expect(page.getByTestId('member.sheet')).toHaveCount(0)
    }
  })
})

// ------------------------------------------------------------------ connect

test.describe('the connect action, as the seed has it', () => {
  test.beforeEach(async ({ page }) => {
    await signInAs(page, DEV)
  })

  test('Katharina: Angefragt, with the hint', async ({ page }) => {
    await openSheet(page, await idOf('katharina@trappist.local'), 'Katharina Fischer')
    await expect(actions(page)).toHaveAttribute('data-state', 'requested')
    await expect(page.getByTestId('member.requestedButton')).toHaveText('Angefragt')
    await expect(page.getByTestId('member.requestedHint')).toHaveText('Noch einmal tippen, um die Anfrage zurückzuziehen.')
    await expect(page.getByTestId('member.connect')).toBeHidden()
    await shot(page, '03-state-requested')
  })

  test('Anna: connected, "Nachricht" opens the chat with her', async ({ page }) => {
    await openSheet(page, await idOf('anna@trappist.local'), 'Anna Becker')
    await expect(actions(page)).toHaveAttribute('data-state', 'connected')
    await expect(page.getByTestId('member.message')).toHaveText('Nachricht')
    await shot(page, '05-state-connected')

    // The chat (e2e/chat.spec.ts has the rest): the sheet is gone with the query.
    await page.getByTestId('member.message').click()
    await expect(page).toHaveURL(/\/inbox\/[0-9a-f-]{36}$/)
    await expect(page.getByTestId('chat.name')).toHaveText('Anna Becker')
    await expect(page.getByTestId('member.sheet')).toHaveCount(0)
  })

  test('Greta, whose request Dev declined: nothing between them, Verbinden', async ({ page }) => {
    await openSheet(page, await idOf('greta@trappist.local'), 'Greta Hansen')
    await expect(actions(page)).toHaveAttribute('data-state', 'none')
    await expect(page.getByTestId('member.connect')).toHaveText('Verbinden')
  })

  test('Johanna asked Dev: Annehmen and Ablehnen; accepting connects (and is put back)', async ({ page }) => {
    const johanna = await idOf('johanna@trappist.local')
    const dev = await idOf(DEV)
    try {
      await openSheet(page, johanna, 'Johanna Krüger')
      await expect(actions(page)).toHaveAttribute('data-state', 'incoming')
      await expect(page.getByTestId('member.accept')).toHaveText('Annehmen')
      await expect(page.getByTestId('member.decline')).toHaveText('Ablehnen')
      await shot(page, '04-state-incoming')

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
})

test.describe('the connect action, between members of the test', () => {
  test('Verbinden → Angefragt → confirm → withdrawn → Verbinden, and the confirm can be declined', async ({ page }) => {
    const [ida, berit] = [await fresh('Ida Anfragerin'), await fresh('Berit Adressatin')]
    await signInAs(page, ida.email)
    await openSheet(page, berit.id, 'Berit Adressatin')

    await expect(actions(page)).toHaveAttribute('data-state', 'none')
    await shot(page, '06-state-none')

    // The height of the area is the same in every state: nothing moves.
    const heightNone = (await actions(page).boundingBox())!.height

    await page.getByTestId('member.connect').click()
    await expect(actions(page)).toHaveAttribute('data-state', 'requested')
    await expect(page.getByTestId('member.requestedButton')).toBeVisible()
    expect((await actions(page).boundingBox())!.height).toBe(heightNone)

    // It is on the server: berit sees it as incoming.
    const hers = createConnections(berit.client)
    await expect.poll(async () => (await hers.state(ida.id)).data?.state).toBe('incoming')

    // First tap asks, "Behalten" keeps the request.
    await page.getByTestId('member.requestedButton').click()
    await expect(actions(page)).toHaveAttribute('data-state', 'withdraw')
    await expect(page.getByTestId('member.withdrawAsk')).toHaveText('Anfrage zurückziehen?')
    expect((await actions(page).boundingBox())!.height).toBe(heightNone)
    await shot(page, '07-withdraw-confirm')
    await page.getByTestId('member.withdrawKeep').click()
    await expect(actions(page)).toHaveAttribute('data-state', 'requested')

    // Second time: withdrawn.
    await page.getByTestId('member.requestedButton').click()
    await page.getByTestId('member.withdrawConfirm').click()
    await expect(actions(page)).toHaveAttribute('data-state', 'none')
    await expect(page.getByTestId('member.connect')).toBeVisible()
    await expect.poll(async () => (await hers.state(ida.id)).data?.state).toBe('none')
  })

  test('a decline from the addressee: she sees none, the requester keeps seeing Angefragt', async ({ page, browser }) => {
    const [karla, lotte] = [await fresh('Karla Fragt'), await fresh('Lotte Lehnt')]
    await signInAs(page, karla.email)
    await openSheet(page, lotte.id, 'Lotte Lehnt')
    await page.getByTestId('member.connect').click()
    await expect(actions(page)).toHaveAttribute('data-state', 'requested')
    // Wait until it has arrived: the first state of the other side reads it.
    const hers = createConnections(lotte.client)
    await expect.poll(async () => (await hers.state(karla.id)).data?.state).toBe('incoming')

    const other = await signedInContext(browser, lotte.email)
    try {
      await openSheet(other.page, karla.id, 'Karla Fragt')
      await expect(actions(other.page)).toHaveAttribute('data-state', 'incoming')
      await other.page.getByTestId('member.decline').click()
      await expect(actions(other.page)).toHaveAttribute('data-state', 'none')
      await expect(other.page.getByTestId('member.connect')).toBeVisible()
      await shot(other.page, '08-declined-addressee')
    } finally {
      await other.context.close()
    }

    // Nothing has changed for the one who asked, however often she looks.
    await page.reload()
    await expect(page.getByTestId('member.name')).toHaveText('Lotte Lehnt')
    await expect(actions(page)).toHaveAttribute('data-state', 'requested')
    await expect(page.getByTestId('member.requestedHint')).toBeVisible()
  })

  test('a refusal puts the state back with the sentence (the rate limit, answered by the stack)', async ({ page }) => {
    const [mia, nele] = [await fresh('Mia Muss Warten'), await fresh('Nele Neugierig')]
    await signInAs(page, mia.email)
    await openSheet(page, nele.id, 'Nele Neugierig')

    // The database counts twenty a day; to reach it the request is refused the way it refuses.
    await page.route('**/rest/v1/rpc/request_connection', async (route) => {
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({ code: 'P0001', message: 'connection_rate_limited', details: null, hint: null }),
      })
    })
    await page.getByTestId('member.connect').click()
    await expect(page.getByTestId('member.error')).toContainText(
      'Du hast in den letzten 24 Stunden schon 20 Anfragen geschickt. Bitte versuch es später noch einmal.',
    )
    await expect(actions(page)).toHaveAttribute('data-state', 'none')
    await expect(page.getByTestId('member.connect')).toBeVisible()
    await shot(page, '10-error-reverted')

    // The next try (the stack answers for itself again) clears it and goes through.
    await page.unroute('**/rest/v1/rpc/request_connection')
    await page.getByTestId('member.connect').click()
    await expect(actions(page)).toHaveAttribute('data-state', 'requested')
    await expect(page.getByTestId('member.error')).toHaveCount(0)
  })
})

// ------------------------------------------------------------------ funkeln

/**
 * "Funkeln" (docs/MOTION.md): the motion of the connect pill. The sparks are in
 * the page only while they fly, so whether any were ever made is counted from
 * the moment the sheet is open.
 *
 * With `FUNKELN_SHOTS=<dir>` the flows also leave frame sequences there.
 */
const FRAMES = process.env.FUNKELN_SHOTS

async function countSparks(page: Page) {
  await page.evaluate(() => {
    const w = window as { __sparks?: number }
    w.__sparks = 0
    new MutationObserver((records) => {
      for (const record of records)
        for (const node of record.addedNodes)
          if (node instanceof Element && node.matches('[data-testid="member.spark"]')) w.__sparks = (w.__sparks ?? 0) + 1
    }).observe(document.body, { childList: true, subtree: true })
  })
}
const sparksMade = (page: Page) => page.evaluate(() => (window as { __sparks?: number }).__sparks ?? 0)

/** The sheet at medium, frame after frame for `ms`, as fast as the browser hands them out. */
async function frames(page: Page, name: string, ms = 1600) {
  if (!FRAMES) return
  const viewport = page.viewportSize()!
  const top = (await page.getByTestId('member.grabber').locator('..').boundingBox())!.y
  const clip = { x: 0, y: top, width: viewport.width, height: viewport.height - top }
  const start = Date.now()
  for (let i = 0; Date.now() - start < ms; i++) {
    await page.screenshot({ path: `${FRAMES}/${name}-${String(i).padStart(2, '0')}.png`, clip })
  }
}

/** The pill's resting look: which label shows. */
const shownLabel = (page: Page) =>
  page.evaluate(() => {
    const labels = [...document.querySelectorAll<HTMLElement>('.funkeln-label')]
    return labels.filter((el) => Number(getComputedStyle(el).opacity) > 0.99).map((el) => el.textContent?.trim())
  })

test.describe('Funkeln, the connect pill in motion', () => {
  test('Verbinden: sparks rise and are gone, the pill ends at Angefragt', async ({ page }) => {
    const [ada, bea] = [await fresh('Ada Funkelt'), await fresh('Bea Bekommt')]
    await signInAs(page, ada.email)
    await openSheet(page, bea.id, 'Bea Bekommt')
    await countSparks(page)

    await page.getByTestId('member.connect').click()
    await expect(page.getByTestId('member.spark')).toHaveCount(7)
    await expect(actions(page)).toHaveAttribute('data-state', 'requested')
    await frames(page, 'request')
    // Gone after the flight (1.3 s, the last one 0.4 s later).
    await expect(page.getByTestId('member.spark')).toHaveCount(0, { timeout: 4000 })
    expect(await sparksMade(page)).toBe(7)
    await expect(page.getByTestId('member.requestedButton')).toHaveText('Angefragt')
    await expect.poll(() => shownLabel(page)).toEqual(['Angefragt'])
    await expect.poll(async () => (await createConnections(bea.client).state(ada.id)).data?.state).toBe('incoming')

    // Taking it back: the calm way, no spark.
    await countSparks(page)
    await page.getByTestId('member.requestedButton').click()
    await page.getByTestId('member.withdrawConfirm').click()
    await frames(page, 'withdraw', 1000)
    await expect(actions(page)).toHaveAttribute('data-state', 'none')
    await expect.poll(() => shownLabel(page)).toEqual(['Verbinden'])
    expect(await sparksMade(page)).toBe(0)
  })

  test('with Reduce Motion it is a crossfade: not one spark', async ({ browser }) => {
    const [cara, dora] = [await fresh('Cara Ruhig'), await fresh('Dora Ruhig')]
    const context = await browser.newContext({ ...test.info().project.use, reducedMotion: 'reduce' })
    const page = await context.newPage()
    try {
      await signInAs(page, cara.email)
      await openSheet(page, dora.id, 'Dora Ruhig')
      await countSparks(page)
      await page.getByTestId('member.connect').click()
      await frames(page, 'calm-request', 800)
      await expect(actions(page)).toHaveAttribute('data-state', 'requested')
      await expect.poll(() => shownLabel(page)).toEqual(['Angefragt'])
      await sleep(1500)
      expect(await sparksMade(page)).toBe(0)
    } finally {
      await context.close()
    }
  })

  test('a refusal on the way turns it back to Verbinden, with the sentence', async ({ page }) => {
    const [eva, fia] = [await fresh('Eva Abgewiesen'), await fresh('Fia Fern')]
    await signInAs(page, eva.email)
    await openSheet(page, fia.id, 'Fia Fern')
    // Refused the way the database refuses, half a second in: mid-flight.
    await page.route('**/rest/v1/rpc/request_connection', async (route) => {
      await sleep(500)
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({ code: 'P0001', message: 'connection_rate_limited', details: null, hint: null }),
      })
    })
    await countSparks(page)
    await page.getByTestId('member.connect').click()
    await expect(page.getByTestId('member.spark').first()).toBeAttached()
    await frames(page, 'error', 1400)
    await expect(page.getByTestId('member.error')).toContainText('Du hast in den letzten 24 Stunden schon 20 Anfragen geschickt.')
    await expect(actions(page)).toHaveAttribute('data-state', 'none')
    await expect(page.getByTestId('member.connect')).toBeVisible()
    await expect(page.getByTestId('member.spark')).toHaveCount(0)
    await expect.poll(() => shownLabel(page)).toEqual(['Verbinden'])
    expect(await sparksMade(page)).toBe(7)
  })

  test('Annehmen: the pill fills, three sparks rise, and it is Nachricht', async ({ page }) => {
    const [gina, hede] = [await fresh('Gina Fragt'), await fresh('Hede Nimmt')]
    expect((await createConnections(gina.client).request(hede.id)).error).toBeNull()
    await signInAs(page, hede.email)
    await openSheet(page, gina.id, 'Gina Fragt')
    await expect(actions(page)).toHaveAttribute('data-state', 'incoming')
    await countSparks(page)

    await page.getByTestId('member.accept').click()
    await expect(actions(page)).toHaveAttribute('data-state', 'connected')
    await frames(page, 'accept', 1400)
    await expect(page.getByTestId('member.spark')).toHaveCount(0, { timeout: 4000 })
    expect(await sparksMade(page)).toBe(3)
    await expect(page.getByTestId('member.message')).toHaveText('Nachricht')
    await expect.poll(() => shownLabel(page)).toEqual(['Nachricht'])
    await expect.poll(async () => (await createConnections(gina.client).state(hede.id)).data?.state).toBe('connected')
  })

  test('her yes, found while the sheet is open: Angefragt becomes Nachricht with the three sparks', async ({ page }) => {
    const [ina, jule] = [await fresh('Ina Wartet'), await fresh('Jule Sagt Ja')]
    await signInAs(page, ina.email)
    await openSheet(page, jule.id, 'Jule Sagt Ja')
    await page.getByTestId('member.connect').click()
    const hers = createConnections(jule.client)
    await expect.poll(async () => (await hers.state(ina.id)).data?.state).toBe('incoming')
    // She says yes while Ina still looks at "Angefragt".
    const pending = await hers.state(ina.id)
    expect((await hers.respond(pending.data!.id!, true)).error).toBeNull()
    await expect(page.getByTestId('member.spark')).toHaveCount(0, { timeout: 4000 })

    // Ina wants to take it back; the database says it is answered, and the state read again is hers.
    await countSparks(page)
    await page.getByTestId('member.requestedButton').click()
    await page.getByTestId('member.withdrawConfirm').click()
    await expect(actions(page)).toHaveAttribute('data-state', 'connected')
    await frames(page, 'her-yes', 1400)
    await expect(page.getByTestId('member.message')).toBeVisible()
    await expect.poll(() => sparksMade(page)).toBe(3)
    await expect.poll(() => shownLabel(page)).toEqual(['Nachricht'])
  })
})
