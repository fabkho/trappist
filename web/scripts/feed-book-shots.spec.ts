import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { devices, expect, test, type Page } from '@playwright/test'
import { createFeed, newBookDraft, newPostId, dayOf, type BookDraft } from '../app/data/feed'
import { NO_HANDLES, NO_MORE } from '../app/data/more'
import { createProfile } from '../app/data/profile'
import { completeMember, signUpMember } from '../tests/support/member'
import { sql } from '../tests/support/stack'
import { signInWithSession } from '../e2e/support/session'

/**
 * The book posts (r10-feed-book): 390 × 844 in Papier and Blau into FEED_SHOTS — the four kinds of card in the feed (reading
 * with its bar, finished with stars and a verdict, a call with its joiners, a passage on the blurred cover), what a tap opens
 * (the book sheet, the list of joiners, the passage large) and the composer for each status. The covers come from Open Library
 * through a stubbed route, the book search too (the stack serves no Edge Functions). A script, not a test
 * (run: playwright test -c playwright.guide.config.ts feed-book-shots).
 */
const OUT = process.env.FEED_SHOTS || '/tmp/feed-book-shots'
mkdirSync(OUT, { recursive: true })

test.use({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE', timezoneId: 'Europe/Berlin' })

const COVERS: Record<string, number> = { 'Der Zauberberg': 2056242, Verity: 8747160, 'Homo faber': 116218, 'Effi Briest': 756212 }
const PATHS: Record<string, string> = {
  'Der Zauberberg': 'books/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1.jpg',
  Verity: 'books/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa2.jpg',
  'Homo faber': 'books/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa3.jpg',
  'Effi Briest': 'books/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa4.jpg',
}

async function setTheme(page: Page, theme: 'papier' | 'blau') {
  await page.addInitScript((t) => window.localStorage.setItem('bookretreats.theme', t), theme)
}

async function stub(page: Page, covers: Record<string, Buffer>) {
  // Our copy of a cover: the file at its public address.
  await page.route('**/storage/v1/object/public/covers/books/**', async (route) => {
    const path = new URL(route.request().url()).pathname.split('/covers/')[1]!
    const title = Object.keys(PATHS).find((t) => PATHS[t] === path)
    const body = title ? covers[title] : undefined
    if (!body) return route.fulfill({ status: 404 })
    return route.fulfill({ status: 200, contentType: 'image/jpeg', body })
  })
  // The book search and the cover keeper (Edge Function `books`).
  await page.route('**/functions/v1/books**', async (route) => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const body = route.request().postDataJSON() as { q?: string; store?: string } | null
    if (body?.store) return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ cover: PATHS['Homo faber'] }) })
    return route.fulfill({
      status: 200,
      headers: cors,
      contentType: 'application/json',
      body: JSON.stringify({
        items: [
          { title: 'Homo faber', author: 'Max Frisch', year: 1957, cover: 'https://example.test/homo.jpg', isbn: '9783518368541', blurb: 'Walter Faber, Ingenieur und Technikgläubiger, begegnet auf einer Schiffsreise einer jungen Frau.' },
          { title: 'Mein Name sei Gantenbein', author: 'Max Frisch', year: 1964, cover: null, isbn: null, blurb: null },
        ],
      }),
    })
  })
}

const book = (title: string, author: string): NonNullable<BookDraft['book']> => ({ title, author, source: null, isbn: null, blurb: null })

test('feed book shots', async ({ browser }) => {
  test.setTimeout(300_000)
  const covers: Record<string, Buffer> = {}
  for (const [title, id] of Object.entries(COVERS)) {
    covers[title] = Buffer.from(await (await fetch(`https://covers.openlibrary.org/b/id/${id}-L.jpg`)).arrayBuffer())
  }
  const ida = await signUpMember('Ida Brandt')
  const lena = await signUpMember('Lena Voss')
  const marta = await signUpMember('Marta Kern')
  const sofia = await signUpMember('Sofia Ahlers')
  const hanna = await signUpMember('Hanna Roth')
  const berit = await signUpMember('Berit Kaiser')
  for (const m of [ida, lena, marta, sofia, hanna, berit]) await completeMember(m)

  // Berit is the one who looks: Homo faber is among her Lieblingsbücher, Der Zauberberg on her SuB.
  const profile = createProfile(berit.client)
  await profile.setBooks('top', [{ title: 'Homo Faber', author: 'Max Frisch' }, { title: 'Stoner', author: 'John Williams' }, { title: 'Die Wand', author: 'Marlen Haushofer' }])
  const more = await profile.saveMore({ ...NO_MORE, ...NO_HANDLES, screens: [], subBooks: [{ title: 'Der Zauberberg', author: 'Thomas Mann' }] })
  if (more.error) throw new Error(more.error)

  const feed = (m: typeof ida) => createFeed(m.client)
  const make = async (m: typeof ida, body: string, draft: Partial<BookDraft>, title: string, minutesAgo: number) => {
    const r = await feed(m).createBook(newPostId(), 'all', body, { ...newBookDraft(), ...draft, book: draft.book ?? book(title, '') })
    if (r.error) throw new Error(r.error)
    await sql('update public.feed_book_posts set book_cover = $2 where post_id = $1', [r.data.id, PATHS[title]])
    await sql("update public.feed_posts set created_at = now() - make_interval(mins => $2) where id = $1", [r.data.id, minutesAgo])
    return r.data.id
  }
  const soon = dayOf(new Date(Date.now() + 17 * 24 * 3600_000))
  // Oldest first.
  const quote = await make(sofia, 'Der letzte Satz. Ich habe das Buch zugeklappt und eine Weile nur dagesessen.', { status: 'quote', book: book('Effi Briest', 'Theodor Fontane'), quote: 'Ach, Luise, lass … das ist ein zu weites Feld.', quotePage: '299' }, 'Effi Briest', 60 * 26)
  const call = await make(marta, 'Hat jemand Lust, Homo faber zusammen zu lesen? Es ist dünn, wir schaffen es in drei Wochen.', { status: 'buddy', book: book('Homo faber', 'Max Frisch'), startsOn: soon }, 'Homo faber', 60 * 5)
  for (const m of [lena, sofia, hanna, ida]) await feed(m).joinBook(call)
  await make(lena, 'In zwei Tagen durch. Wer hat es auch gelesen?', { status: 'finished', book: book('Verity', 'Colleen Hoover'), rating: 4, verdict: 'Ein Thriller, bei dem ich nachts das Licht anließ.' }, 'Verity', 180)
  await make(ida, 'Seit zwei Wochen jeden Abend ein Kapitel. Langsam, aber ich möchte nichts davon verpassen.', { status: 'reading', book: book('Der Zauberberg', 'Thomas Mann'), page: '320', pageCount: '1008' }, 'Der Zauberberg', 14)

  for (const theme of ['papier', 'blau'] as const) {
    const context = await browser.newContext({ ...test.info().project.use })
    const page = await context.newPage()
    await setTheme(page, theme)
    await stub(page, covers)
    await signInWithSession(page, berit)
    await page.goto('/feed')
    await expect(page.getByTestId('feed.screen')).toHaveAttribute('data-status', 'ready')
    const shot = (name: string) => page.screenshot({ path: join(OUT, `${theme}-${name}.png`) })
    const card = (text: string) => page.getByTestId('feed.post').filter({ hasText: text })
    const settle = () => page.waitForTimeout(700)

    // The cards in the feed.
    for (const [name, text] of [['1-lese-gerade', 'Zauberberg'], ['2-gerade-beendet', 'Verity'], ['3-wer-liest-mit', 'Homo faber'], ['4-stelle', 'Effi Briest']] as const) {
      const c = card(text).first()
      await expect(c.getByTestId('feed.bookPost')).toBeVisible()
      await c.scrollIntoViewIfNeeded()
      await c.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await settle()
      await shot(`feed-${name}`)
    }
    await expect(card('Zauberberg').getByTestId('feed.shelfHint')).toHaveAttribute('data-shelf', 'sub')
    await expect(card('Homo faber').getByTestId('feed.shelfHint')).toHaveAttribute('data-shelf', 'top')
    await expect(card('Verity').getByTestId('feed.shelfHint')).toHaveCount(0)

    // What a tap opens.
    await card('Zauberberg').getByTestId('feed.book').click()
    await expect(page.getByTestId('book.sheet')).toBeVisible()
    await settle()
    await shot('tippen-1-buchblatt')
    await page.getByTestId('book.sheet').getByRole('button', { name: 'Fertig' }).click()
    await page.waitForTimeout(500)

    const callCard = card('Homo faber').first()
    await callCard.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await callCard.getByTestId('feed.bookJoiners').click()
    await expect(page.getByTestId('feed.joinersSheet')).toBeVisible()
    await expect(page.getByTestId('feed.joiner').first()).toBeVisible()
    await settle()
    await shot('tippen-2-wer-liest-mit')
    await page.getByTestId('feed.joinersSheet').getByRole('button', { name: 'Fertig' }).click()
    await page.waitForTimeout(500)
    await callCard.getByTestId('feed.bookJoin').click()
    await expect(callCard.getByTestId('feed.bookJoin')).toHaveAttribute('aria-pressed', 'true')
    await callCard.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await settle()
    await shot('tippen-3-ich-bin-dabei')
    await callCard.getByTestId('feed.bookJoin').click()
    await expect(callCard.getByTestId('feed.bookJoin')).toHaveAttribute('aria-pressed', 'false')

    const quoteCard = card('Effi Briest').first()
    await quoteCard.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await quoteCard.getByTestId('feed.quote').click()
    await expect(page.getByTestId('feed.quoteSheet')).toBeVisible()
    await settle()
    await shot('tippen-4-stelle-gross')
    await page.getByTestId('feed.quoteToBook').click()
    await expect(page.getByTestId('book.sheet')).toBeVisible()
    await settle()
    await shot('tippen-5-stelle-zum-buch')
    await page.getByTestId('book.sheet').getByRole('button', { name: 'Fertig' }).click()
    await page.waitForTimeout(500)

    // The composer: the kind „Buch“, the search, each status.
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.getByTestId('feed.compose').click()
    await expect(page.getByTestId('feed.composer')).toBeVisible()
    await page.getByTestId('feed.kind.book').click()
    await expect(page.getByTestId('feed.composerBook')).toBeVisible()
    await settle()
    await shot('verfassen-1-buch-waehlen')
    await page.getByTestId('feed.composerBookSearch').click()
    await page.getByTestId('feed.bookSearchQuery').fill('Homo faber')
    await expect(page.getByTestId('feed.bookSearchSuggestion').first()).toBeVisible()
    await settle()
    await shot('verfassen-2-suche')
    await page.getByTestId('feed.bookSearchSuggestion').first().click()
    await expect(page.getByTestId('feed.composerBookRow')).toBeVisible()
    await page.getByTestId('feed.bookPage').fill('120')
    await page.getByTestId('feed.bookPageCount').fill('232')
    await page.getByTestId('feed.composerText').fill('Ich bin begeistert, so viel Sprache auf so wenigen Seiten.')
    await settle()
    await shot('verfassen-3-lese-gerade')
    await page.getByTestId('feed.bookStatus.finished').click()
    await page.getByTestId('feed.bookStar.4').click()
    await page.getByTestId('feed.bookVerdictInput').fill('Hat mich bis zur letzten Seite nicht losgelassen.')
    await settle()
    await shot('verfassen-4-gerade-beendet')
    await page.getByTestId('feed.bookStatus.buddy').click()
    await settle()
    await shot('verfassen-5-wer-liest-mit')
    await page.getByTestId('feed.bookStatus.quote').click()
    await page.getByTestId('feed.bookQuoteInput').fill('Ach, Luise, lass … das ist ein zu weites Feld.')
    await page.getByTestId('feed.bookQuotePage').fill('299')
    await settle()
    await shot('verfassen-6-stelle')
    await context.close()
  }
})
