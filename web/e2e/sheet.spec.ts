import { expect, test, type Locator, type Page } from '@playwright/test'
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
  // Let the settle finish: a drag needs the sheet to stand still (opening slide, measure of medium).
  await standsStill(page.getByTestId('member.sheet'))
}

/**
 * Waits until a sheet stands still: no animation of its own is running and its top edge has stayed
 * put for a quarter of a second. Stability alone is not enough: release 1.15.0's runner
 * (two cores, the dev server compiling alongside) read the text sheet's "rest" at 107 px and at 45 px
 * on its two tries where it stands at -4, i.e. mid-slide yet "still" for 250 ms (a stalled frame; not
 * reproduced on a laptop, even under load). An animation counts as running until the page has had the
 * frame that finishes it. (#182 took the fixed 600 ms wait away without a stand-in: on the
 * runner the first drag then started in the slide and the sheet was let go of closed, "member.sheet" gone.)
 */
async function standsStill(sheet: Locator) {
  await expect
    .poll(
      () =>
        sheet.evaluate(
          (el) =>
            new Promise<boolean>((resolve) => {
              const before = el.getBoundingClientRect().top
              setTimeout(() => resolve(el.getAnimations().length === 0 && before === el.getBoundingClientRect().top), 250)
            }),
        ),
      { timeout: 10_000 },
    )
    .toBe(true)
}

/**
 * The height between the two detents as the sheet stands them now: medium is measured
 * from its parts (the grabber, the head, the action footer), large is a share of the
 * screen, so it moves with the viewport, the fonts and the height of her head. Read from
 * the sheet's own tokens (`--detent-medium`, `--detent-large`): no number to keep in
 * step by hand, and a drag of exactly this lands on the other detent.
 */
async function detentSpan(page: Page): Promise<number> {
  return page.evaluate(() => {
    const sheet = document.querySelector('[data-testid="member.sheet"]') as HTMLElement
    const style = getComputedStyle(sheet)
    const height = window.innerHeight
    const medium = height - Number.parseFloat(style.getPropertyValue('--detent-medium'))
    const large = height - Number.parseFloat(style.getPropertyValue('--detent-large')) * height
    return Math.round(medium - large)
  })
}

/**
 * A finger on the grabber, moving `dy` px (negative = up) at about a human pace: a move
 * every 12 px or so, so a slower runner is never handed one leap it could read as
 * something else. Then it waits until Vaul has let go of the sheet (`vaul-dragging`
 * gone): a drag that does not end moves no detent, and the assertion that follows would
 * only say "large" where "medium" was wanted (MemberSheet's `noNativeDrag` has the why).
 */
async function dragGrabber(page: Page, dy: number, { steps = Math.max(14, Math.round(Math.abs(dy) / 12)), pause = 16 } = {}) {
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
  await expect
    .poll(() => page.evaluate(() => !document.querySelector('[data-testid="member.sheet"]')?.classList.contains('vaul-dragging')))
    .toBe(true)
}

/**
 * A finger on the sheet's content: touch events dispatched by hand (WebKit's desktop build has no
 * `Touch` constructor, and Playwright's touchscreen only taps), starting on whatever stands at
 * (`x`, `y`) and moving `dy` px (negative = up) in `steps` moves, `pause` ms apart. No browser pans
 * for these, so the page stands in for it: a move that nobody `preventDefault`ed scrolls the
 * scroller's content (`member.scroll`) by the finger's distance, which is what the browser would have done.
 * Returns the moves the sheet took for itself (`defaultPrevented`), how far the content
 * scrolled, and, for the member sheet, `follow`: before every move (a pause after the last one,
 * as a frame would show it) how far the finger, the sheet's top edge and the action footer's top
 * edge have come from where they started (px, up is negative).
 */
async function touchDrag(
  page: Page,
  from: { x: number; y: number },
  dy: number,
  { steps = 16, pause = 16, scroller: selector = '[data-testid="member.scroll"]' } = {},
) {
  return page.evaluate(
    async ({ x, y, dy, steps, pause, selector }) => {
      const target = document.elementFromPoint(x, y)!
      const scroller = document.querySelector<HTMLElement>(selector)!
      const before = scroller.scrollTop
      const fire = (type: string, py: number) => {
        const point = [{ identifier: 1, clientX: x, clientY: py, target }]
        const event = new Event(type, { bubbles: true, cancelable: true })
        const touches = type === 'touchend' ? [] : point
        Object.defineProperties(event, { touches: { value: touches }, targetTouches: { value: touches }, changedTouches: { value: point } })
        target.dispatchEvent(event)
        return event.defaultPrevented
      }
      const sheet = document.querySelector('[data-testid="member.sheet"]')
      const footer = document.querySelector('[data-testid="member.actions"]')
      const topOf = (el: Element | null) => el?.getBoundingClientRect().top ?? 0
      const sheet0 = topOf(sheet)
      const footer0 = topOf(footer)
      const follow: { finger: number; sheet: number; footer: number }[] = []
      const look = () => follow.push({ finger: last - y, sheet: topOf(sheet) - sheet0, footer: topOf(footer) - footer0 })
      let taken = 0
      let last = y
      fire('touchstart', y)
      for (let i = 1; i <= steps; i++) {
        await new Promise((resolve) => setTimeout(resolve, pause))
        look()
        const py = y + (dy * i) / steps
        if (fire('touchmove', py)) taken++
        else scroller.scrollTop -= py - last
        last = py
      }
      await new Promise((resolve) => setTimeout(resolve, pause))
      look()
      fire('touchend', y + dy)
      return { taken, scrolled: scroller.scrollTop - before, follow }
    },
    { ...from, dy, steps, pause, selector },
  )
}

const sheetTop = (page: Page) => page.evaluate(() => document.querySelector('[data-testid="member.sheet"]')!.getBoundingClientRect().top)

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
  // Her exact age, as the database counts it (`public.age_from`, the function the sheet reads): it
  // moves with the calendar, so it is read, not written down — and read on the German day, which is
  // the day the app counts from. `age(birth_date)` alone counts from the *session's* day, and a CI
  // stack's session runs in UTC: on her birthday between 00:00 and 02:00 German time that read one
  // year less than the sheet showed (release run 38184876904: „30 · Hamburg“ against her 31).
  const [{ age }] = await sql<{ age: number }>(
    "select extract(year from age((now() at time zone 'Europe/Berlin')::date, birth_date))::int as age from public.profiles where id = $1",
    [clara],
  )
  // Age, birthday (day and month, never the year) and town in one mono line.
  await expect(page.getByTestId('member.meta')).toContainText(String(age))
  await expect(page.getByTestId('member.meta')).toContainText('Hamburg')
  await expect(page.getByTestId('member.birthday')).toHaveAttribute('aria-label', /^Geburtstag \d{1,2}\. \p{L}+$/u)
  await expect(page.getByTestId('profile.initials')).toHaveText('CW')

  // The same head and body as Mein Profil: her words, the facts, her Top 3, Hat mir nicht gefallen;
  // and what the two share (`shared_with()`), which her own profile never shows.
  await expect(page.getByTestId('profile.about')).toContainText('Lese am liebsten an der Elbe')
  // Her weekend is a Volume (the seed's second), never its title.
  await expect(page.getByTestId('profile.weekends')).toContainText('Volume 2')
  await expect(page.getByTestId('profile.weekends')).not.toContainText('Meeresrauschen')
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

test('her photo opens large from the sheet and closes again, the sheet stays', async ({ page }) => {
  // The seed has no photos: her row is given one in the response, and the picture is drawn here.
  await page.route('**/rest/v1/rpc/member_profile*', async (route) => {
    const response = await route.fetch()
    const body = await response.json()
    const patch = (row: Record<string, unknown>) => ({ ...row, avatar_path: `${row.id}/avatar.jpg` })
    await route.fulfill({ response, json: Array.isArray(body) ? body.map(patch) : patch(body) })
  })
  await page.route('**/storage/v1/object/public/avatars/**', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c9a27e"/><stop offset="1" stop-color="#4a6a8a"/></linearGradient></defs><rect width="1024" height="1024" fill="url(#g)"/><circle cx="512" cy="400" r="170" fill="#f3e9dc"/><ellipse cx="512" cy="860" rx="320" ry="260" fill="#f3e9dc"/></svg>',
    }),
  )
  await page.addInitScript(() => {
    const theme = new URLSearchParams(location.search).get('theme')
    if (theme) localStorage.setItem('bookretreats.theme', theme)
  })
  await signInAs(page, DEV)
  const clara = await idOf('clara@trappist.local')
  await page.goto(`/karte?mitglied=${clara}`)
  const button = page.getByTestId('profile.photoButton')
  await expect(button).toHaveAttribute('aria-label', 'Foto von Clara Weber vergrößern')
  await expect(button.locator('img')).toBeVisible()

  await button.click()
  await expect(page.getByTestId('profile.viewerImage')).toBeVisible()
  await page.getByTestId('profile.viewerClose').click()
  await expect(page.getByTestId('profile.viewer')).toHaveCount(0)
  await expect(page.getByTestId('member.sheet')).toBeVisible()

  // Esc closes the picture first, the sheet only on the next press.
  await button.click()
  await expect(page.getByTestId('profile.viewerImage')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('profile.viewer')).toHaveCount(0)
  await expect(page.getByTestId('member.sheet')).toBeVisible()

  // A finger's swipe down closes it as well (the picture follows it, then shrinks home); the sheet stays.
  await button.click()
  const picture = page.getByTestId('profile.viewerImage')
  await expect(picture).toBeVisible()
  // The opening plays over about a third of a second; the swipe starts on the picture once it stands.
  await page.waitForTimeout(500)
  const box = (await picture.boundingBox())!
  const swipe = await touchDrag(page, { x: box.x + box.width / 2, y: box.y + box.height / 2 }, 220)
  expect(swipe.taken).toBeGreaterThan(0)
  await expect(page.getByTestId('profile.viewer')).toHaveCount(0)
  await expect(page.getByTestId('member.sheet')).toBeVisible()
})

test('a finger takes the sheet up to large, down to medium and away; the back button closes it as well', async ({ page }) => {
  await signInAs(page, DEV)
  const clara = await idOf('clara@trappist.local')
  await openSheet(page, clara, 'Clara Weber')
  const sheet = page.getByTestId('member.sheet')
  await expect(sheet).toHaveAttribute('data-detent', 'medium')

  // The distance between the two detents as this screen stands them: medium is measured from the
  // grabber, her head and the footer, large is a share of the screen, so it is another number on
  // another viewport, font or name. The 330 px the flow used to drag by was one screen's number:
  // 130 px more than that height on a laptop (the sheet ended up 12 px short of what MemberSheet
  // reads as a close, and the detent it landed on only because Vaul takes the nearer one), and
  // short of it on a screen where her head is taller.
  const span = await detentSpan(page)

  // Up: the large detent, held there while the finger goes the rest of the way.
  await dragGrabber(page, -(span + 60))
  await expect(sheet).toHaveAttribute('data-detent', 'large')
  await sleep(700)

  // Down by the height between the detents: back at medium.
  await dragGrabber(page, span)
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

test('a finger in the content scrolls it until its top, then takes the sheet: down to medium and away, up again to grow it first', async ({ page }) => {
  await signInAs(page, DEV)
  const clara = await idOf('clara@trappist.local')
  await openSheet(page, clara, 'Clara Weber')
  const sheet = page.getByTestId('member.sheet')
  const scroll = page.getByTestId('member.scroll')
  const span = await detentSpan(page)
  const at = async () => {
    const box = (await scroll.boundingBox())!
    return { x: box.x + box.width / 2, y: box.y + 140 }
  }

  // At medium the content is no scroller: a finger up on it grows the sheet, to large, and no further.
  const grew = await touchDrag(page, await at(), -(span + 60))
  expect(grew.taken).toBeGreaterThan(0)
  // On its way there the sheet is under the finger at every step, not easing after it, and the
  // action footer stands still at the bottom of the screen (r10: the sheet's transition ran on).
  const onTheWay = grew.follow.filter((step) => step.finger > -span)
  expect(onTheWay.length).toBeGreaterThan(8)
  for (const step of onTheWay) {
    expect(Math.abs(step.sheet - step.finger)).toBeLessThanOrEqual(1)
    expect(Math.abs(step.footer)).toBeLessThanOrEqual(1)
  }
  await expect(sheet).toHaveAttribute('data-detent', 'large')
  await sleep(700)
  await expect.poll(() => scroll.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)

  // At large, content scrolled down: a finger down scrolls it back and the sheet stays where it is.
  await scroll.evaluate((el) => (el.scrollTop = 400))
  const top = await sheetTop(page)
  const scrolledBack = await touchDrag(page, await at(), 150)
  expect(scrolledBack.taken).toBe(0)
  expect(scrolledBack.scrolled).toBeLessThan(-100)
  expect(await sheetTop(page)).toBeCloseTo(top, 0)
  await expect(sheet).toHaveAttribute('data-detent', 'large')

  // One gesture from there: down past the top of the content, the sheet follows the rest of the way
  // (the content has 250 px left to scroll; the finger goes 250 + span + 40 and lets go slowly).
  const left = await scroll.evaluate((el) => el.scrollTop)
  expect(left).toBeGreaterThan(0)
  const handOff = await touchDrag(page, await at(), left + span + 40, { steps: 30, pause: 30 })
  expect(handOff.taken).toBeGreaterThan(0)
  await expect(sheet).toHaveAttribute('data-detent', 'medium')
  expect(await scroll.evaluate((el) => el.scrollTop)).toBe(0)
  await sleep(700)

  // Up again from medium: the sheet grows first, and what is left of the finger's way scrolls.
  await touchDrag(page, await at(), -(span + 60))
  await expect(sheet).toHaveAttribute('data-detent', 'large')
  await sleep(700)
  expect(await scroll.evaluate((el) => el.scrollTop)).toBeGreaterThan(20)

  // Back at the top of the content, a long finger down lets the sheet go.
  await scroll.evaluate((el) => (el.scrollTop = 0))
  await touchDrag(page, await at(), 250, { steps: 5, pause: 8 })
  await expect(page).not.toHaveURL(/mitglied/)
  await expect(sheet).toHaveCount(0)
})

test('a finger in a text sheet scrolls it until its top, then takes the sheet away', async ({ page }) => {
  await signInAs(page, DEV)
  await page.goto('/profil/einstellungen')
  await page.getByTestId('settings.whatsNew').click()
  const sheet = page.getByTestId('whatsNew')
  await expect(sheet).toBeVisible()
  const body = '[data-sheet-body]'
  const scroller = { scroller: body }
  // A release note is short: this one is made long enough to scroll.
  await page.evaluate((sel) => {
    const spacer = document.createElement('div')
    spacer.style.height = '1600px'
    document.querySelector(sel)!.append(spacer)
  }, body)
  await standsStill(sheet)
  // At rest a UiSheet has no transform: the slide is over, whatever the frames did.
  await expect(sheet).toHaveCSS('transform', 'none')
  const box = (await page.locator(body).boundingBox())!
  const at = { x: box.x + box.width / 2, y: box.y + 160 }
  const top = () => sheet.evaluate((el) => el.getBoundingClientRect().top)
  const rest = await top()

  // Scrolled down: a finger down scrolls it back and the sheet stays; one up scrolls on.
  await page.evaluate((sel) => (document.querySelector(sel)!.scrollTop = 300), body)
  const back = await touchDrag(page, at, 120, scroller)
  expect(back.taken).toBe(0)
  expect(back.scrolled).toBeLessThan(-100)
  expect(await top()).toBeCloseTo(rest, 0)
  const on = await touchDrag(page, at, -80, scroller)
  expect(on.taken).toBe(0)
  expect(on.scrolled).toBeGreaterThan(60)

  // At the top, a short slow pull springs back, and a long one lets the sheet go.
  await page.evaluate((sel) => (document.querySelector(sel)!.scrollTop = 0), body)
  const pull = await touchDrag(page, at, 40, { ...scroller, steps: 20, pause: 30 })
  expect(pull.taken).toBeGreaterThan(0)
  await expect.poll(top).toBeCloseTo(rest, 0)
  await expect(sheet).toBeVisible()
  await touchDrag(page, at, 220, { ...scroller, steps: 12 })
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
