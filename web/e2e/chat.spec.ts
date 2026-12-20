import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { connectMembers } from '../tests/support/conversation'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { sql } from '../tests/support/stack'
import { seedFeatureIntroSeen } from './support/feature-intro'

/**
 * The 1:1 chat and sharing a number (#16, #17), between two members of the
 * test's own, each in her own browser context. Three journeys: live (one writes, the other sees
 * it arrive without a reload and reads it; both react, a double tap puts a ❤️ and takes it back),
 * first contact (her number, the question, the card on both sides), and a bad network (an
 * answer lost on the way, a failing server, then offline: failed, tap to retry, queued, once each).
 * Members are made and connected through the data layer (`completeMember`, `connectMembers`);
 * each context starts with the session the fixture signed in with, so no code is mailed per test.
 * The rules are tests/chat-rules.test.ts, tests/save-queue.test.ts and
 * supabase/tests/message_reactions_test.sql.
 */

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
  await seedFeatureIntroSeen(page, member.id)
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
  await page.goto(`/friends/${conversation}`)
  await expect(page.getByTestId('chat.screen')).toHaveAttribute('data-status', 'ready')
  await expect(page.getByTestId('chat.name')).toHaveText(name)
}

async function send(page: Page, text: string) {
  await page.getByTestId('chat.input').fill(text)
  await page.getByTestId('chat.send').click()
}

/** A finger held on `target` long enough for the reaction bar (450 ms). */
async function longPress(page: Page, target: ReturnType<Page['locator']>) {
  // A finger on a bubble leaves the field alone on an iPhone (the keyboard stays, the chips stay folded); this
  // desktop WebKit would blur it, so the chips unfold and the thread shifts under the press. Blur it first.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.waitForTimeout(400)
  const box = (await target.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.waitForTimeout(600)
  await page.mouse.up()
}

const bubbles = (page: Page, text: string) => page.getByTestId('chat.message').filter({ hasText: text })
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
  test('Ida writes, Berit sees it arrive live and reads it, both react, a double tap puts a ❤️ and takes it back', async ({ page, browser }) => {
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

      // Berit: it arrives, on the left.
      const hers = bubbles(other.page, 'Hallo Berit')
      await expect(hers).toBeVisible({ timeout: 10_000 })
      await expect(hers).not.toHaveAttribute('data-mine', 'true')

      // Berit has it on screen: it is read, and Ida sees "Gelesen" under her last one.
      await expect(mine).toHaveAttribute('data-delivery', 'sent')
      await expect(page.getByTestId('chat.read')).toHaveText('Gelesen', { timeout: 10_000 })
      await expect(mine.getByTestId('chat.read')).toBeVisible()

      // Berit answers; Ida's next one moves "Gelesen" only once that is read too.
      await send(other.page, 'Wunderbar. Ich habe drei Bücher mitgebracht.')
      await expect(bubbles(page, 'drei Bücher')).toBeVisible({ timeout: 10_000 })
      await send(page, 'Welche denn?')
      await expect(bubbles(other.page, 'Welche denn?')).toBeVisible({ timeout: 10_000 })
      await expect(bubbles(page, 'Welche denn?').getByTestId('chat.read')).toBeVisible({ timeout: 10_000 })
      await expect(page.getByTestId('chat.read')).toHaveCount(1)

      // Berit reacts to Ida's question with a long press: the bar over the bubble, 📚.
      // Ida sees the pill on her bubble without a reload; the same again takes it back.
      const question = bubbles(other.page, 'Welche denn?')
      await longPress(other.page, question.getByTestId('chat.bubble'))
      const bar = other.page.getByTestId('chat.reactionBar')
      await expect(bar).toBeVisible()
      await bar.locator('[data-testid="chat.reactionPick"][data-emoji="📚"]').click()
      await expect(bar).toHaveCount(0)
      await expect(question.getByTestId('chat.reactions')).toHaveAttribute('data-emoji', '📚')
      const onMine = bubbles(page, 'Welche denn?').getByTestId('chat.reactions')
      await expect(onMine).toHaveAttribute('data-emoji', '📚', { timeout: 10_000 })
      await expect(onMine).toHaveAttribute('aria-label', 'Reaktionen: Bücher von ihr')
      // Ida answers with the same: one pill, a count of two.
      await bubbles(page, 'Welche denn?').getByTestId('chat.react').focus()
      await page.keyboard.press('Enter')
      await page.locator('[data-testid="chat.reactionPick"][data-emoji="📚"]').click()
      await expect(question.getByTestId('chat.reactions')).toHaveAttribute('aria-label', 'Reaktionen: Bücher von euch beiden ×2', {
        timeout: 10_000,
      })
      await question.getByTestId('chat.reactions').click()
      await other.page.locator('[data-testid="chat.reactionPick"][data-emoji="📚"]').click()
      await expect(onMine).toHaveAttribute('aria-label', 'Reaktionen: Bücher von dir', { timeout: 10_000 })

      // Answering one message (r10): the long press's bar carries „Antworten“ (the swipe is the
      // finger's; the screenshots' script drives that one). The quote stands over the field, the
      // answer carries it inside its bubble, Berit sees it live, and a tap on the quote jumps back
      // to the message it answers and rings it.
      // Her answer quotes the same words, so the thread holds two bubbles with them: the original first.
      const original = bubbles(page, 'drei Bücher').first()
      await original.getByTestId('chat.react').focus()
      await page.keyboard.press('Enter')
      await original.getByTestId('chat.reactionReply').click()
      await expect(page.getByTestId('chat.quoteBar')).toBeVisible()
      await expect(page.getByTestId('chat.quoteBarName')).toHaveText('Berit Leserin')
      await expect(page.getByTestId('chat.quoteBarPreview')).toHaveText('Wunderbar. Ich habe drei Bücher mitgebracht.')
      await send(page, 'Erzähl!')
      await expect(page.getByTestId('chat.quoteBar')).toHaveCount(0)
      const answer = bubbles(page, 'Erzähl!')
      await expect(answer.getByTestId('chat.quoteName')).toHaveText('Berit Leserin')
      // Berit: the same message, live, quoting her own ("Du" on her side).
      const seen = bubbles(other.page, 'Erzähl!')
      await expect(seen).toBeVisible({ timeout: 10_000 })
      await expect(seen.getByTestId('chat.quoteName')).toHaveText('Du')
      await expect(seen.getByTestId('chat.quotePreview')).toHaveText('Wunderbar. Ich habe drei Bücher mitgebracht.')
      await answer.getByTestId('chat.quote').click()
      await expect(original).toHaveAttribute('data-highlight', 'true')
      await expect(original).not.toHaveAttribute('data-highlight', 'true', { timeout: 5_000 })

      // Nothing twice, on either side or in the table.
      await expect(bubbles(page, 'Hallo Berit')).toHaveCount(1)
      await expect(bubbles(other.page, 'Hallo Berit')).toHaveCount(1)
      expect(await rowsWith(conversation, 'Hallo Berit, wie war das Wochenende?')).toBe(1)

      // A double tap puts my ❤️ on a message, liked or mine, and the next one takes it back.
      await send(page, 'Hallo Berit, schön dich zu sehen.')
      await expect(bubbles(other.page, 'schön dich')).toBeVisible({ timeout: 10_000 })

      // Berit double-taps Ida's message: ❤️ on it, and live on Ida's side.
      const liked = bubbles(other.page, 'schön dich')
      await liked.getByTestId('chat.bubble').dblclick()
      await expect(liked.getByTestId('chat.reactions')).toHaveAttribute('data-emoji', '❤️')
      await expect(liked.getByTestId('chat.heartPop')).toHaveCount(0, { timeout: 5_000 })
      await expect(other.page.getByTestId('chat.reactionBar')).toHaveCount(0)
      await expect(bubbles(page, 'schön dich').getByTestId('chat.reactions')).toHaveAttribute('data-emoji', '❤️', {
        timeout: 10_000,
      })
      // No word got selected by the second click.
      expect(await other.page.evaluate(() => window.getSelection()?.toString() ?? '')).toBe('')

      // Ida double-taps her own message: both hearts, one pill, a 2.
      await bubbles(page, 'schön dich').getByTestId('chat.bubble').dblclick()
      await expect(bubbles(page, 'schön dich').getByTestId('chat.reactions')).toHaveAttribute('aria-label', 'Reaktionen: Herz von euch beiden ×2', {
        timeout: 10_000,
      })

      // Berit again: liked is gone, Ida's stays.
      await liked.getByTestId('chat.bubble').dblclick()
      await expect(liked.getByTestId('chat.reactions')).toHaveAttribute('aria-label', 'Reaktionen: Herz von ihr')
      // Ida again: nothing left.
      await bubbles(page, 'schön dich').getByTestId('chat.bubble').dblclick()
      await expect(bubbles(page, 'schön dich').getByTestId('chat.reactions')).toHaveCount(0)
      await expect(liked.getByTestId('chat.reactions')).toHaveCount(0, { timeout: 10_000 })

      // A single tap does nothing, and a long press still opens the bar.
      await liked.getByTestId('chat.bubble').click()
      await expect(liked.getByTestId('chat.reactions')).toHaveCount(0)
      await longPress(other.page, liked.getByTestId('chat.bubble'))
      await expect(other.page.getByTestId('chat.reactionBar')).toBeVisible()
    } finally {
      await other.context.close()
    }
  })
})

// ------------------------------------------------------------ bad network

test('a bad network: an answer lost on the way, a failing server, then offline: failed, retried, queued, once each', async ({ page, browser }) => {
  const { ida, berit, conversation } = await pair()
  await signInWithSession(page, ida)
  const other = await contextFor(browser, berit)
  try {
    await openChat(page, conversation, 'Berit Leserin')
    await openChat(other.page, conversation, 'Ida Schreiberin')

    let calls = 0
    let failing = true
    let release!: () => void
    const held = new Promise<void>((resolve) => (release = resolve))
    await page.route('**/rest/v1/rpc/send_message', async (route) => {
      calls++
      if (calls === 1) {
        // A slow server first; then it reaches the database, and the answer never comes back.
        await held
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
    // Sending never waits: the bubble is there at once, "Wird gesendet …".
    await expect(bubble).toHaveAttribute('data-delivery', 'sending')
    await expect(bubble.getByTestId('chat.sending')).toHaveText('Wird gesendet …')
    release()
    // The server's own row reaches her through the channel, matched by its client id:
    // it is sent, even though her send's answer was lost.
    await expect(bubble).toHaveAttribute('data-delivery', 'sent', { timeout: 10_000 })
    await expect(bubbles(other.page, 'Kommt das an?')).toHaveCount(1, { timeout: 10_000 })

    // The next one meets a server that fails: it says so, and a tap sends it again.
    await send(page, 'Und das hier?')
    const second = bubbles(page, 'Und das hier?')
    await expect(second).toHaveAttribute('data-delivery', 'failed', { timeout: 10_000 })
    await expect(second.getByTestId('chat.failed')).toHaveText('Nicht gesendet. Tippen, um es noch einmal zu versuchen.')

    failing = false
    await second.getByTestId('chat.retry').click()
    await expect(second).toHaveAttribute('data-delivery', 'sent', { timeout: 10_000 })
    await expect(bubbles(other.page, 'Und das hier?')).toHaveCount(1, { timeout: 10_000 })

    // Once each, everywhere.
    await expect(bubbles(page, 'Kommt das an?')).toHaveCount(1)
    await expect(bubbles(page, 'Und das hier?')).toHaveCount(1)
    expect(await rowsWith(conversation, 'Kommt das an?')).toBe(1)
    expect(await rowsWith(conversation, 'Und das hier?')).toBe(1)

    // Offline: the banner, a queued message, and it goes out when she is back.
    await page.context().setOffline(true)
    await expect(page.getByTestId('chat.offline')).toHaveText('Keine Verbindung. Wir versuchen es gleich noch einmal.')
    await send(page, 'Im Funkloch geschrieben')
    const queued = bubbles(page, 'Im Funkloch geschrieben')
    await expect(queued).toHaveAttribute('data-delivery', 'sending')
    await page.waitForTimeout(1_500)
    expect(await rowsWith(conversation, 'Im Funkloch geschrieben')).toBe(0)

    await page.context().setOffline(false)
    await expect(page.getByTestId('chat.offline')).toBeHidden({ timeout: 10_000 })
    await expect(queued).toHaveAttribute('data-delivery', 'sent', { timeout: 15_000 })
    await expect(bubbles(other.page, 'Im Funkloch geschrieben')).toHaveCount(1, { timeout: 15_000 })
    expect(await rowsWith(conversation, 'Im Funkloch geschrieben')).toBe(1)
  } finally {
    await other.context.close()
  }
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
      // The sheet's panel carries no attributes of its own; the step is on its content.
      const step = sheet.locator('[data-step]')
      await expect(step).toHaveAttribute('data-step', 'enter')
      // The field has the keyboard at once: focused within the tap that opened the sheet (iOS).
      await expect(page.getByTestId('chat.phoneInput')).toBeFocused()
      await page.getByTestId('chat.phoneNext').click()
      await expect(page.getByTestId('chat.phoneError')).toHaveText('Gib deine Nummer ein.')
      await page.getByTestId('chat.phoneInput').fill('12')
      await page.getByTestId('chat.phoneNext').click()
      await expect(page.getByTestId('chat.phoneError')).toHaveText(
        'Das sieht nicht nach einer Telefonnummer aus. Bitte gib sie mit Vorwahl ein, z. B. 0151 23456789.',
      )
      await page.getByTestId('chat.phoneInput').fill('0151 2345 6789')
      await page.getByTestId('chat.phoneNext').click()

      // Stored privately, as the database normalised it; the question with the number.
      await expect(step).toHaveAttribute('data-step', 'confirm')
      await expect(page.getByTestId('chat.phoneConfirmNumber')).toHaveText('+49 151 2345 6789')
      await expect(page.getByTestId('chat.phoneConfirmText')).toHaveText('Deine Nummer wird nur in diesem Chat geteilt.')
      const [stored] = await sql<{ phone: string }>('select phone from public.member_phones where profile_id = $1', [ida.id])
      expect(stored?.phone).toBe('+4915123456789')
      expect(await rowsWith(conversation, '+4915123456789')).toBe(0)

      await page.getByTestId('chat.phoneShare').click()
      await expect(sheet).toBeHidden()

      // Hers: the card at once.
      const mine = page.getByTestId('chat.message').filter({ has: page.getByTestId('chat.phoneCard') })
      await expect(mine).toHaveAttribute('data-mine', 'true')
      await expect(mine.getByTestId('chat.phoneNumber')).toHaveText('+49 151 2345 6789')
      await expect(mine).toHaveAttribute('data-delivery', 'sent')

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

      // One row, carrying the number; nowhere on her profile.
      expect(await rowsWith(conversation, '+4915123456789')).toBe(1)
      await other.page.getByTestId('chat.profile').click()
      await expect(other.page.getByTestId('member.name')).toHaveText('Ida Schreiberin')
      await expect(other.page.getByTestId('member.sheet')).not.toContainText('2345')
      await expect(other.page.getByTestId('member.sheet')).not.toContainText('+49')

      // The next time she shares, she is asked only the question.
      await page.getByTestId('chat.sharePhone').click()
      await expect(step).toHaveAttribute('data-step', 'confirm')
      await expect(page.getByTestId('chat.phoneConfirmNumber')).toHaveText('+49 151 2345 6789')
      // "Andere Nummer": back to the field, prefilled, with the keyboard.
      await page.getByTestId('chat.phoneChange').click()
      await expect(step).toHaveAttribute('data-step', 'enter')
      await expect(page.getByTestId('chat.phoneInput')).toBeFocused()
      await expect(page.getByTestId('chat.phoneInput')).toHaveValue('+4915123456789')
      await page.getByTestId('chat.phoneSheet.cancel').click()
      await expect(sheet).toBeHidden()
      expect(await rowsWith(conversation, '+4915123456789')).toBe(1)
    } finally {
      await other.context.close()
    }
  })
})

// ------------------------------------------------------------------ a group

test.describe('a group made by hand', () => {
  test('Ida makes a group with Berit and Clara and writes; Berit sees it arrive live in her list and in the chat and answers; Ida sees Berit\'s name over it; then Ida starts the buddy read „Emma“ in three chapters, marks chapter 1 and comments on it, and Berit sees the pill, opens chapter 1 through the confirm and sees the comment arrive', async ({ page, browser }) => {
    const [ida, berit, clara] = await Promise.all([signUpMember('Ida Schreiberin'), signUpMember('Berit Leserin'), signUpMember('Clara Wandert')])
    await Promise.all([completeMember(ida), completeMember(berit), completeMember(clara)])
    await Promise.all([connectMembers(ida, berit), connectMembers(ida, clara)])
    await signInWithSession(page, ida)
    // Berit waits on Friends, so the new group has to find her there, live.
    const other = await contextFor(browser, berit)
    try {
      await other.page.goto('/friends')
      await expect(other.page.getByTestId('inbox.conversation')).toHaveCount(1)

      // „Neue Gruppe“: one sheet — name it and pick at least two others.
      await page.goto('/friends')
      await page.getByTestId('inbox.newGroup').click()
      const picker = page.getByTestId('groupNew.picker')
      await expect(picker).toBeVisible()
      await expect(page.getByTestId('groupNew.heading')).toHaveAttribute('aria-expanded', 'true')
      await expect(picker.getByTestId(`groupNew.picker.option.${berit.id}`)).toBeVisible()
      await expect(page.getByTestId('groupNew.action')).toBeDisabled()
      await page.getByTestId('groupNew.title').fill('Krimi-Runde')
      await picker.getByTestId(`groupNew.picker.option.${berit.id}`).click()
      await expect(page.getByTestId('groupNew.action')).toBeDisabled()
      await picker.getByTestId(`groupNew.picker.option.${clara.id}`).click()
      await expect(page.getByTestId('groupNew.tray')).toContainText('Clara')
      await expect(page.getByTestId('groupNew.action')).toBeEnabled()
      await page.getByTestId('groupNew.action').click()

      // She lands in the new chat, which opens with the line the database wrote.
      await expect(page).toHaveURL(/\/friends\/[0-9a-f-]{36}$/)
      await expect(page.getByTestId('chat.screen')).toHaveAttribute('data-status', 'ready')
      await expect(page.getByTestId('chat.name').first()).toHaveText('Krimi-Runde')
      await expect(page.getByTestId('chat.system')).toHaveText('Du hast die Gruppe erstellt.')

      // Berit: the group is in her list at once, without a reload; she opens it.
      const row = other.page.locator('[data-testid="inbox.conversation"][data-kind="group"]')
      await expect(row).toBeVisible({ timeout: 10_000 })
      await expect(row.getByTestId('inbox.conversationLink')).toHaveText('Krimi-Runde')
      await send(page, 'Willkommen in der Runde!')
      await expect(row.getByTestId('inbox.conversationPreview')).toContainText('Ida: Willkommen in der Runde!', { timeout: 10_000 })
      await row.getByTestId('inbox.conversationLink').click()
      await expect(other.page.getByTestId('chat.screen')).toHaveAttribute('data-status', 'ready')
      await expect(bubbles(other.page, 'Willkommen in der Runde!')).toBeVisible({ timeout: 10_000 })
      await expect(other.page.getByTestId('chat.system').first()).toHaveText('Ida hat die Gruppe erstellt.')

      // She answers in the chat; Ida sees it arrive with Berit's name over it.
      await send(other.page, 'Danke, ich freue mich!')
      const answer = bubbles(page, 'Danke, ich freue mich!')
      await expect(answer).toBeVisible({ timeout: 10_000 })
      await expect(answer.getByTestId('chat.sender')).toHaveText('Berit')
      await expect(answer).not.toHaveAttribute('data-mine', 'true')

      // Buddy reads (G12), one step more: Ida, admin, starts „Emma“ with three chapters, marks chapter 1 and comments on it;
      // Berit sees the pill, opens chapter 1 through the confirm and sees the comment arrive.
      // The book is typed as it is (the search only helps: Return takes the title); the function `books` is not asked for real.
      await page.route('**/functions/v1/books**', (route) => {
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' } })
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [], cover: null }) })
      })
      await page.getByTestId('group.infoButton').click()
      await page.getByTestId('group.buddyNew').click()
      await page.getByTestId('buddy.setupBookSearch').click()
      await page.getByTestId('buddy.setupSearchQuery').fill('Emma')
      await page.getByTestId('buddy.setupSearchTyped').click()
      await expect(page.getByTestId('buddy.setupBook')).toContainText('Emma')
      await page.getByTestId('buddy.setupCount').fill('3')
      await expect(page.getByTestId('buddy.setupPreviewRow')).toHaveCount(3)
      await page.getByTestId('buddy.setup.action').click()
      await expect(page).toHaveURL(/\/friends\/[0-9a-f-]{36}\/lesen\/[0-9a-f-]{36}$/)
      await expect(page.getByTestId('buddy.title')).toHaveText('Emma')
      await expect(page.getByTestId('buddy.chapter.row')).toHaveCount(4)

      // Berit, still in the group chat, sees the pill come, live; a member has none of the admins' entries.
      const pill = other.page.getByTestId('buddy.pill')
      await expect(pill).toBeVisible({ timeout: 10_000 })
      await expect(other.page.getByTestId('buddy.pillText')).toHaveText('Buddy-Read · Emma')

      // Ida marks chapter 1 and opens its thread.
      await page.getByTestId('buddy.stand').click()
      await page.getByTestId('buddy.markerOption.1').check()
      await page.getByTestId('buddy.markerSheet.action').click()
      await expect(page.getByTestId('buddy.stand')).toContainText('Bis Kapitel 1 gelesen')
      await page.getByTestId('buddy.chapter.row').first().click()
      await expect(page.getByTestId('chat.screen')).toHaveAttribute('data-status', 'ready')
      await expect(page.getByTestId('buddy.threadLabel')).toHaveText('Kapitel 1')

      // Berit opens the buddy read, then chapter 1: it is veiled for her (not started), so she confirms first.
      await pill.click()
      await expect(other.page.getByTestId('buddy.title')).toHaveText('Emma')
      await expect(other.page.getByTestId('buddy.menu')).toHaveCount(0)
      await expect(other.page.getByTestId('buddy.chapter.row').first()).toHaveAttribute('data-veiled', 'true')
      await other.page.getByTestId('buddy.chapter.row').first().click()
      await expect(other.page.getByTestId('buddy.peek')).toContainText('Kapitel 1 kann dir etwas verraten.')
      await other.page.getByTestId('buddy.peek.confirm').click()
      await expect(other.page.getByTestId('chat.screen')).toHaveAttribute('data-status', 'ready')
      await expect(other.page.getByTestId('buddy.threadLabel')).toHaveText('Kapitel 1')

      // Ida comments on chapter 1; it arrives in Berit's thread, live, with Ida's name over it.
      await send(page, 'Emma ist schrecklich eingebildet.')
      const comment = bubbles(other.page, 'Emma ist schrecklich eingebildet.')
      await expect(comment).toBeVisible({ timeout: 10_000 })
      await expect(comment.getByTestId('chat.sender')).toHaveText('Ida')
      // Her answer is the group chat's no longer: Berit's chat shows none of it.
      await other.page.getByTestId('chat.back').click()
      await other.page.getByTestId('buddy.back').click()
      await expect(other.page.getByTestId('chat.screen')).toHaveAttribute('data-status', 'ready')
      await expect(bubbles(other.page, 'Emma ist schrecklich eingebildet.')).toHaveCount(0)
    } finally {
      await other.context.close()
    }
  })
})
