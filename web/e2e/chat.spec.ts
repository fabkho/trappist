import { randomUUID } from 'node:crypto'
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { connectMembers } from '../tests/support/conversation'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { sql } from '../tests/support/stack'

/**
 * The 1:1 chat and sharing a number (#16, #17), between two members of the
 * test's own, each in her own browser context: one writes, the other sees it
 * arrive live, without a reload. Members are made and connected through the
 * data layer (`completeMember`, `connectMembers`); each context starts with
 * the session the fixture signed in with, so no code is mailed per test.
 *
 * With `CHAT_SHOTS=<dir>` the flows also leave screenshots there.
 */

const SHOTS = process.env.CHAT_SHOTS

async function shot(page: Page, name: string) {
  if (!SHOTS) return
  // Let the Arrive motion and any crossfade finish: a screenshot is a still.
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

type Pair = { ida: Member; berit: Member; conversation: string }

/** Two complete members, connected (Ida asked, Berit said yes), and their conversation. */
async function pair(): Promise<Pair> {
  const [ida, berit] = await Promise.all([signUpMember('Ida Schreiberin'), signUpMember('Berit Leserin')])
  await Promise.all([completeMember(ida), completeMember(berit)])
  const conversation = await connectMembers(ida, berit)
  return { ida, berit, conversation }
}

/**
 * Hands the fixture's session to the page before the app starts, the way
 * supabase-js keeps it in localStorage. The fixture's own client stops
 * refreshing, so it cannot rotate the token out from under the page.
 */
async function signInWithSession(page: Page, member: Member) {
  const { data } = await member.client.auth.getSession()
  if (!data.session) throw new Error('Fixture member has no session')
  member.client.auth.stopAutoRefresh()
  const key = (member.client.auth as unknown as { storageKey: string }).storageKey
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

async function contextFor(browser: Browser, member: Member): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ ...test.info().project.use })
  const page = await context.newPage()
  await signInWithSession(page, member)
  return { context, page }
}

/** Opens the chat and waits until the thread is there. */
async function openChat(page: Page, conversation: string, name: string) {
  await page.goto(`/inbox/${conversation}`)
  await expect(page.getByTestId('chat.screen')).toHaveAttribute('data-status', 'ready')
  await expect(page.getByTestId('chat.name')).toHaveText(name)
}

async function send(page: Page, text: string) {
  await page.getByTestId('chat.input').fill(text)
  await page.getByTestId('chat.send').click()
}

const bubbles = (page: Page, text: string) => page.getByTestId('chat.message').filter({ hasText: text })
/** The message whose text is exactly `text` (`Nachricht 1`, not `Nachricht 12`). */
const exactly = (page: Page, text: string) =>
  page.getByTestId('chat.message').filter({ has: page.getByTestId('chat.bubble').getByText(text, { exact: true }) })

async function rowsWith(conversation: string, body: string): Promise<number> {
  const [row] = await sql<{ n: string }>(
    'select count(*) as n from public.messages where conversation_id = $1 and body = $2',
    [conversation, body],
  )
  return Number(row!.n)
}

/** `count` texts from `from`, one a minute, the last a while ago: enough for two pages. */
async function backlog(conversation: string, from: Member, to: Member, count: number) {
  await sql(
    `insert into public.messages (conversation_id, sender_id, kind, body, client_id, created_at)
     select $1, case when n % 3 = 0 then $3::uuid else $2::uuid end, 'text', 'Nachricht ' || n, gen_random_uuid(),
            now() - interval '2 days' + n * interval '1 minute'
       from generate_series(1, $4::int) as n`,
    [conversation, from.id, to.id, count],
  )
}

// ------------------------------------------------------------------- live

test.describe('two members, live', () => {
  test('Ida writes, Berit sees it arrive without a reload, and Ida sees it read', async ({ page, browser }) => {
    const { ida, berit, conversation } = await pair()
    await signInWithSession(page, ida)
    const other = await contextFor(browser, berit)
    try {
      await openChat(page, conversation, 'Berit Leserin')
      await openChat(other.page, conversation, 'Ida Schreiberin')

      // The conversation starts with the line the database wrote on the yes.
      await expect(page.getByTestId('chat.system')).toHaveText('Ihr seid jetzt verbunden.')
      await expect(page.getByTestId('chat.day').first()).toHaveText('Heute')

      await send(page, 'Hallo Berit, wie war das Wochenende?')
      // Hers at once, on the right, in the accent.
      const mine = bubbles(page, 'Hallo Berit')
      await expect(mine).toHaveAttribute('data-mine', 'true')
      await expect(page.getByTestId('chat.input')).toHaveValue('')

      // Berit: it arrives, with the Arrive motion, on the left.
      const hers = bubbles(other.page, 'Hallo Berit')
      await expect(hers).toBeVisible({ timeout: 10_000 })
      await expect(hers).not.toHaveAttribute('data-mine', 'true')
      await expect(hers).toHaveClass(/chat-arrive/)

      // Berit has it on screen: it is read, and Ida sees "Gelesen" under her last one.
      await expect(mine).toHaveAttribute('data-delivery', 'sent')
      await expect(page.getByTestId('chat.read')).toHaveText('Gelesen', { timeout: 10_000 })
      await expect(mine.getByTestId('chat.read')).toBeVisible()

      // Berit answers; Ida's next one moves "Gelesen" only once that is read too.
      await send(other.page, 'Wunderbar. Ich habe drei Bücher mitgebracht.')
      await expect(bubbles(page, 'drei Bücher')).toBeVisible({ timeout: 10_000 })
      await expect(bubbles(page, 'drei Bücher')).toHaveClass(/chat-arrive/)
      await send(page, 'Welche denn?')
      await expect(bubbles(other.page, 'Welche denn?')).toBeVisible({ timeout: 10_000 })
      await expect(bubbles(page, 'Welche denn?').getByTestId('chat.read')).toBeVisible({ timeout: 10_000 })
      await expect(page.getByTestId('chat.read')).toHaveCount(1)
      await shot(page, '01-chat-live')

      // Nothing twice, on either side or in the table.
      await expect(bubbles(page, 'Hallo Berit')).toHaveCount(1)
      await expect(bubbles(other.page, 'Hallo Berit')).toHaveCount(1)
      expect(await rowsWith(conversation, 'Hallo Berit, wie war das Wochenende?')).toBe(1)
    } finally {
      await other.context.close()
    }
  })

  test('the head opens her profile sheet; back leads to the inbox', async ({ page }) => {
    const { ida, conversation } = await pair()
    await signInWithSession(page, ida)
    await openChat(page, conversation, 'Berit Leserin')
    await page.getByTestId('chat.profile').click()
    await expect(page).toHaveURL(/mitglied=/)
    await expect(page.getByTestId('member.sheet')).toBeVisible()
    await expect(page.getByTestId('member.name')).toHaveText('Berit Leserin')
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('member.sheet')).toBeHidden()
    await expect(page).not.toHaveURL(/mitglied=/)
    await page.getByTestId('chat.back').click()
    await expect(page).toHaveURL(/\/inbox$/)
  })

  test('"Nachricht" in the profile sheet opens the chat, and the sheet is gone', async ({ page }) => {
    const { ida, berit, conversation } = await pair()
    await signInWithSession(page, ida)
    await page.goto(`/inbox?mitglied=${berit.id}`)
    await expect(page.getByTestId('member.sheet')).toBeVisible()
    await expect(page.getByTestId('member.actions')).toHaveAttribute('data-state', 'connected')
    await page.getByTestId('member.message').click()
    await expect(page).toHaveURL(new RegExp(`/inbox/${conversation}$`))
    await expect(page.getByTestId('chat.name')).toHaveText('Berit Leserin')
    await expect(page.getByTestId('member.sheet')).toHaveCount(0)
  })

  test('a conversation that is not hers reads unavailable, with a way back', async ({ page }) => {
    const { ida } = await pair()
    const { conversation: theirs } = await pair()
    await signInWithSession(page, ida)
    await page.goto(`/inbox/${theirs}`)
    await expect(page.getByTestId('chat.screen')).toHaveAttribute('data-status', 'unavailable')
    await expect(page.getByTestId('chat.unavailable')).toContainText('Dieses Gespräch ist gerade nicht verfügbar.')
    await expect(page.getByTestId('chat.composer')).toHaveCount(0)
    await page.getByTestId('chat.toInbox').click()
    await expect(page).toHaveURL(/\/inbox$/)
  })
})

// ------------------------------------------------------------ optimistic

test.describe('sending never waits', () => {
  test('a slow server: the bubble is there at once, "Wird gesendet …", then sent', async ({ page }) => {
    const { ida, conversation } = await pair()
    await signInWithSession(page, ida)
    await openChat(page, conversation, 'Berit Leserin')
    let release!: () => void
    const held = new Promise<void>((resolve) => (release = resolve))
    await page.route('**/rest/v1/rpc/send_message', async (route) => {
      await held
      await route.continue()
    })

    await send(page, 'Das dauert gerade.')
    const bubble = bubbles(page, 'Das dauert gerade.')
    await expect(bubble).toHaveAttribute('data-delivery', 'sending')
    await expect(bubble).toHaveClass(/chat-arrive-own/)
    await expect(bubble.getByTestId('chat.sending')).toHaveText('Wird gesendet …')
    await shot(page, '04-pending')

    release()
    await expect(bubble).toHaveAttribute('data-delivery', 'sent')
    await expect(bubble.getByTestId('chat.sending')).toHaveCount(0)
    expect(await rowsWith(conversation, 'Das dauert gerade.')).toBe(1)
  })

  test('an answer lost on the way, then a failing server: failed, tap to retry, one message', async ({ page, browser }) => {
    const { ida, berit, conversation } = await pair()
    await signInWithSession(page, ida)
    const other = await contextFor(browser, berit)
    try {
      await openChat(page, conversation, 'Berit Leserin')
      await openChat(other.page, conversation, 'Ida Schreiberin')

      let calls = 0
      let failing = true
      await page.route('**/rest/v1/rpc/send_message', async (route) => {
        calls++
        if (calls === 1) {
          // It reaches the database, the answer never comes back.
          await route.fetch()
          await route.abort('connectionreset')
        } else if (failing) {
          await route.fulfill({ status: 500, json: { message: 'upstream exploded' } })
        } else {
          await route.continue()
        }
      })

      await send(page, 'Kommt das an?')
      const bubble = bubbles(page, 'Kommt das an?')
      await expect(bubble).toBeVisible()
      // The server's own row reaches her through the channel, matched by its client id:
      // it is sent, even though her send's answer was lost.
      await expect(bubble).toHaveAttribute('data-delivery', 'sent', { timeout: 10_000 })
      await expect(bubbles(other.page, 'Kommt das an?')).toHaveCount(1, { timeout: 10_000 })

      // The next one meets a server that fails: it says so, and a tap sends it again.
      await send(page, 'Und das hier?')
      const second = bubbles(page, 'Und das hier?')
      await expect(second).toHaveAttribute('data-delivery', 'failed', { timeout: 10_000 })
      await expect(second.getByTestId('chat.failed')).toHaveText('Nicht gesendet. Tippen, um es noch einmal zu versuchen.')
      await shot(page, '05-failed')

      failing = false
      await second.getByTestId('chat.retry').click()
      await expect(second).toHaveAttribute('data-delivery', 'sent', { timeout: 10_000 })
      await expect(bubbles(other.page, 'Und das hier?')).toHaveCount(1, { timeout: 10_000 })

      // Once each, everywhere.
      await expect(bubbles(page, 'Kommt das an?')).toHaveCount(1)
      await expect(bubbles(page, 'Und das hier?')).toHaveCount(1)
      expect(await rowsWith(conversation, 'Kommt das an?')).toBe(1)
      expect(await rowsWith(conversation, 'Und das hier?')).toBe(1)
    } finally {
      await other.context.close()
    }
  })

  test('a refusal comes back with the database sentence and can be sent again', async ({ page }) => {
    const { ida, conversation } = await pair()
    await signInWithSession(page, ida)
    await openChat(page, conversation, 'Berit Leserin')
    let refuse = true
    await page.route('**/rest/v1/rpc/send_message', async (route) => {
      if (refuse) {
        await route.fulfill({ status: 400, json: { code: 'P0001', message: 'message_rate_limited' } })
      } else await route.continue()
    })
    await send(page, 'Zu viele auf einmal')
    const bubble = bubbles(page, 'Zu viele auf einmal')
    await expect(bubble.getByTestId('chat.failed')).toHaveText(
      'Du hast gerade sehr viele Nachrichten geschickt. Bitte warte einen Moment. Tippen, um es noch einmal zu versuchen.',
    )
    refuse = false
    await bubble.getByTestId('chat.retry').click()
    await expect(bubble).toHaveAttribute('data-delivery', 'sent')
    expect(await rowsWith(conversation, 'Zu viele auf einmal')).toBe(1)
  })
})

// ---------------------------------------------------------------- offline

test('offline: the banner, a queued message, and it goes out when she is back', async ({ page, browser }) => {
  const { ida, berit, conversation } = await pair()
  await signInWithSession(page, ida)
  const other = await contextFor(browser, berit)
  try {
    await openChat(page, conversation, 'Berit Leserin')
    await openChat(other.page, conversation, 'Ida Schreiberin')

    await page.context().setOffline(true)
    await expect(page.getByTestId('chat.offline')).toHaveText('Keine Verbindung. Wir versuchen es gleich noch einmal.')
    await send(page, 'Im Funkloch geschrieben')
    const bubble = bubbles(page, 'Im Funkloch geschrieben')
    await expect(bubble).toHaveAttribute('data-delivery', 'sending')
    await page.waitForTimeout(1_500)
    await shot(page, '06-offline')
    expect(await rowsWith(conversation, 'Im Funkloch geschrieben')).toBe(0)

    await page.context().setOffline(false)
    await expect(page.getByTestId('chat.offline')).toBeHidden({ timeout: 10_000 })
    await expect(bubble).toHaveAttribute('data-delivery', 'sent', { timeout: 15_000 })
    await expect(bubbles(other.page, 'Im Funkloch geschrieben')).toHaveCount(1, { timeout: 15_000 })
    expect(await rowsWith(conversation, 'Im Funkloch geschrieben')).toBe(1)
  } finally {
    await other.context.close()
  }
})

test('a reload with a message still queued sends it once', async ({ page }) => {
  const { ida, conversation } = await pair()
  await signInWithSession(page, ida)
  await openChat(page, conversation, 'Berit Leserin')
  await page.context().setOffline(true)
  await send(page, 'Vor dem Neuladen')
  await expect(bubbles(page, 'Vor dem Neuladen')).toHaveAttribute('data-delivery', 'sending')
  await page.context().setOffline(false)
  await page.reload()
  await expect(page.getByTestId('chat.screen')).toHaveAttribute('data-status', 'ready')
  await expect(bubbles(page, 'Vor dem Neuladen')).toHaveAttribute('data-delivery', 'sent', { timeout: 15_000 })
  await expect(bubbles(page, 'Vor dem Neuladen')).toHaveCount(1)
  expect(await rowsWith(conversation, 'Vor dem Neuladen')).toBe(1)
})

// ----------------------------------------------------------------- paging

test('older messages come in on scrolling up, and what she was reading stays put', async ({ page }) => {
  const { ida, berit, conversation } = await pair()
  // Seventy from two days ago, and the line of the yes from today: 71, a page is 50.
  await backlog(conversation, ida, berit, 70)
  await signInWithSession(page, ida)
  await openChat(page, conversation, 'Berit Leserin')

  // The newest page: the newest at the bottom, in view; the oldest not loaded yet.
  await expect(page.getByTestId('chat.system')).toBeInViewport()
  await expect(exactly(page, 'Nachricht 70')).toHaveCount(1)
  await expect(exactly(page, 'Nachricht 22')).toHaveCount(1)
  await expect(exactly(page, 'Nachricht 21')).toHaveCount(0)
  await shot(page, '08-paging-before')

  // Up to the top: the page before comes in above, and Nachricht 22 does not jump.
  const anchor = exactly(page, 'Nachricht 22')
  await page.getByTestId('chat.list').evaluate((el) => (el.scrollTop = 0))
  await expect(exactly(page, 'Nachricht 21')).toHaveCount(1)
  await expect(exactly(page, 'Nachricht 1')).toHaveCount(1)
  await expect(anchor).toBeInViewport()
  await expect(exactly(page, 'Nachricht 1')).not.toBeInViewport()
  await expect(page.getByTestId('chat.older')).toHaveCount(0)

  // Each day has its separator: the backlog's (a weekday) and today's.
  const days = page.getByTestId('chat.day')
  await expect(days.first()).toHaveText(/^(Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag)$/)
  await expect(days.last()).toHaveText('Heute')
})

// ------------------------------------------------------------------ phone

test.describe('sharing a number', () => {
  test('the first time: her number, the question, then the card on both sides — and never on her profile', async ({
    page,
    browser,
  }) => {
    const { ida, berit, conversation } = await pair()
    // Two from the day before yesterday, so the thread has a day of its own above today's.
    await backlog(conversation, ida, berit, 2)
    await signInWithSession(page, ida)
    const other = await contextFor(browser, berit)
    try {
      await openChat(page, conversation, 'Berit Leserin')
      await openChat(other.page, conversation, 'Ida Schreiberin')

      await page.getByTestId('chat.sharePhone').click()
      const sheet = page.getByTestId('chat.phoneSheet')
      await expect(sheet).toHaveAttribute('data-step', 'enter')
      await page.getByTestId('chat.phoneNext').click()
      await expect(page.getByTestId('chat.phoneError')).toHaveText('Gib deine Nummer ein.')
      await page.getByTestId('chat.phoneInput').fill('12')
      await page.getByTestId('chat.phoneNext').click()
      await expect(page.getByTestId('chat.phoneError')).toHaveText(
        'Das sieht nicht nach einer Telefonnummer aus. Bitte gib sie mit Vorwahl ein, z. B. 0151 23456789.',
      )
      await shot(page, '02a-phone-enter')
      await page.getByTestId('chat.phoneInput').fill('0151 2345 6789')
      await page.getByTestId('chat.phoneNext').click()

      // Stored privately, as the database normalised it; the question with the number.
      await expect(sheet).toHaveAttribute('data-step', 'confirm')
      await expect(page.getByTestId('chat.phoneConfirmNumber')).toHaveText('+49 151 2345 6789')
      await expect(page.getByTestId('chat.phoneConfirmText')).toHaveText('Deine Nummer wird nur in diesem Chat geteilt.')
      const [stored] = await sql<{ phone: string }>('select phone from public.member_phones where profile_id = $1', [ida.id])
      expect(stored?.phone).toBe('+4915123456789')
      expect(await rowsWith(conversation, '+4915123456789')).toBe(0)
      await shot(page, '02b-phone-confirm')

      await page.getByTestId('chat.phoneShare').click()
      await expect(sheet).toBeHidden()

      // Hers: the card at once.
      const mine = page.getByTestId('chat.message').filter({ has: page.getByTestId('chat.phoneCard') })
      await expect(mine).toHaveAttribute('data-mine', 'true')
      await expect(mine.getByTestId('chat.phoneNumber')).toHaveText('+49 151 2345 6789')
      await expect(mine).toHaveAttribute('data-delivery', 'sent')
      await shot(page, '03-phone-card')

      // Berit: the same card, live, with Kopieren and Anrufen.
      const card = other.page.getByTestId('chat.phoneCard')
      await expect(card).toBeVisible({ timeout: 10_000 })
      await expect(card.getByTestId('chat.phoneNumber')).toHaveText('+49 151 2345 6789')
      await expect(card.getByTestId('chat.phoneCall')).toHaveAttribute('href', 'tel:+4915123456789')
      await expect(card.getByTestId('chat.phoneCall')).toHaveText('Anrufen')
      await expect(card.getByTestId('chat.phoneCopy')).toHaveText('Kopieren')
      await other.context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {})
      await card.getByTestId('chat.phoneCopy').click()
      await expect(card.getByTestId('chat.phoneCopy').or(other.page.getByTestId('chat.phoneCopyFailed'))).toBeVisible()
      await shot(other.page, '03b-phone-card-hers')

      // One row, carrying the number; nowhere on her profile.
      expect(await rowsWith(conversation, '+4915123456789')).toBe(1)
      await other.page.getByTestId('chat.profile').click()
      await expect(other.page.getByTestId('member.name')).toHaveText('Ida Schreiberin')
      await expect(other.page.getByTestId('member.sheet')).not.toContainText('2345')
      await expect(other.page.getByTestId('member.sheet')).not.toContainText('+49')

      // The next time she shares, she is asked only the question.
      await page.getByTestId('chat.sharePhone').click()
      await expect(sheet).toHaveAttribute('data-step', 'confirm')
      await expect(page.getByTestId('chat.phoneConfirmNumber')).toHaveText('+49 151 2345 6789')
      await page.getByTestId('chat.phoneCancel').last().click()
      await expect(sheet).toBeHidden()
      expect(await rowsWith(conversation, '+4915123456789')).toBe(1)
    } finally {
      await other.context.close()
    }
  })
})

// --------------------------------------------------------------- keyboard

test('with the keyboard up (a shorter viewport) the composer and the newest message stay in view', async ({ page }) => {
  const { ida, berit, conversation } = await pair()
  await backlog(conversation, ida, berit, 30)
  await signInWithSession(page, ida)
  await openChat(page, conversation, 'Berit Leserin')
  const size = page.viewportSize()!

  await page.getByTestId('chat.input').focus()
  // What iOS leaves above its keyboard.
  await page.setViewportSize({ width: size.width, height: 420 })
  await page.getByTestId('chat.input').fill(`Gleich ${randomUUID().slice(0, 4)}`)

  const composer = (await page.getByTestId('chat.composer').boundingBox())!
  expect(composer.y + composer.height).toBeLessThanOrEqual(420 + 1)
  await expect(page.getByTestId('chat.input')).toBeInViewport()
  await expect(bubbles(page, 'Nachricht 30')).toBeInViewport()
  await expect(page.getByTestId('chat.head')).toBeInViewport()
  await shot(page, '07-keyboard')

  // Sending with it up: the new one is in view right above the composer.
  await page.getByTestId('chat.send').click()
  await expect(page.getByTestId('chat.message').last()).toBeInViewport()
  await expect(page.getByTestId('chat.input')).toHaveValue('')

  // Back to full height: still at the newest.
  await page.setViewportSize(size)
  await expect(page.getByTestId('chat.message').last()).toBeInViewport()
})

// ------------------------------------------------------------- composer

test('the field grows to five lines, then scrolls; on a phone Return is a new line', async ({ page }) => {
  const { ida, conversation } = await pair()
  await signInWithSession(page, ida)
  await openChat(page, conversation, 'Berit Leserin')
  const input = page.getByTestId('chat.input')
  const one = (await input.boundingBox())!.height
  await input.fill('eins')
  await input.press('Enter')
  await input.pressSequentially('zwei')
  await expect(input).toHaveValue('eins\nzwei')
  expect(await rowsWith(conversation, 'eins')).toBe(0)
  const two = (await input.boundingBox())!.height
  expect(two).toBeGreaterThan(one)
  await input.fill(Array.from({ length: 12 }, (_, i) => `Zeile ${i + 1}`).join('\n'))
  const many = (await input.boundingBox())!.height
  await input.fill(Array.from({ length: 30 }, (_, i) => `Zeile ${i + 1}`).join('\n'))
  expect((await input.boundingBox())!.height).toBe(many)
  expect(many).toBeLessThan(one * 4)
})
