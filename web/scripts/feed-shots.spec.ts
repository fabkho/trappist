import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { devices, expect, test, type Page } from '@playwright/test'
import { createFeed, newPostId } from '../app/data/feed'
import { connectMembers } from '../tests/support/conversation'
import { completeMember, signUpMember } from '../tests/support/member'
import { sql } from '../tests/support/stack'
import { signInWithSession } from '../e2e/support/session'

// Feed screenshots (r10-feed-f1): 390 × 844 in Papier and Blau into FEED_SHOTS. A script, not a test
// (run: playwright test -c playwright.guide.config.ts feed-shots).
const OUT = process.env.FEED_SHOTS || '/tmp/feed-shots'
mkdirSync(OUT, { recursive: true })

test.use({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE', timezoneId: 'Europe/Berlin' })

async function setTheme(page: Page, theme: 'papier' | 'blau') {
  await page.addInitScript((t) => window.localStorage.setItem('bookretreats.theme', t), theme)
}

const ago = (hours: number) => `now() - interval '${hours} hours'`

test('feed shots', async ({ browser }) => {
  test.setTimeout(240_000)
  const [ida, nina, berit, clara, dana] = await Promise.all([
    signUpMember('Ida Brandt'),
    signUpMember('Nina Sommer'),
    signUpMember('Berit Kaiser'),
    signUpMember('Clara Wagner'),
    signUpMember('Dana Lang'),
  ])
  for (const m of [ida, nina, berit, clara, dana]) await completeMember(m)
  await connectMembers(ida, berit)
  await sql(`update public.accounts set role = 'admin' where id = $1`, [nina.id])

  const post = async (m: typeof ida, visibility: 'all' | 'friends', body: string) => {
    const created = await createFeed(m.client).create(newPostId(), visibility, body)
    if (created.error) throw new Error(created.error)
    return created.data.id
  }
  const announce = await post(nina, 'all', 'Volume 5 im März: die Anmeldung ist offen.\nWir lesen „Stolz und Vorurteil“ am Kamin. Zwölf Plätze, wer zuerst schreibt …')
  const berits = await post(berit, 'friends', 'Wer hat Lust, im November „Effi Briest“ zusammen zu lesen? Zwei Kapitel pro Woche, sonntags tauschen wir uns aus.')
  const claras = await post(clara, 'all', 'Sonntag, Regen, Stapel. Was liegt bei euch auf dem Nachttisch?')
  const danas = await post(dana, 'all', 'Hallo ihr Lieben, ich bin Dana aus Dresden und war bei Volume 3 dabei. Wer liest gerade was Schönes?')
  await sql(`update public.feed_posts set created_at = ${ago(50)} where id = $1`, [announce])
  await sql(`update public.feed_posts set created_at = ${ago(3)}, body = body where id = $1`, [berits])
  await sql(`update public.feed_posts set edited_at = now() - interval '2 hours' where id = $1`, [berits])
  await sql(`update public.feed_posts set created_at = ${ago(27)} where id = $1`, [claras])
  await sql(`update public.feed_posts set created_at = ${ago(1)} where id = $1`, [danas])
  await createFeed(nina.client).pin(announce)
  for (const [m, emoji, id] of [
    [clara, '❤️', announce], [dana, '📚', announce], [berit, '❤️', announce],
    [clara, '🔥', berits], [ida, '❤️', berits],
    [berit, '😂', claras],
  ] as const) await createFeed(m.client).react(id, m.id, emoji)
  // Dana's one is hidden by the Orga: Dana sees the note.
  const hidden = await post(dana, 'all', 'Ein Beitrag, den die Orga ausgeblendet hat.')
  await createFeed(nina.client).hide(hidden)
  await createFeed(ida.client).report(claras, { reason: 'spam', note: 'Das sieht nach Werbung aus.' })

  for (const theme of ['papier', 'blau'] as const) {
    const context = await browser.newContext({ ...test.info().project.use })
    const page = await context.newPage()
    await setTheme(page, theme)
    await signInWithSession(page, ida)
    const shot = (name: string) => page.screenshot({ path: join(OUT, `${name}-${theme}.png`) })
    await page.goto('/profil')
    await expect(page.getByTestId('tabs.feedDot')).toBeVisible()
    await shot('0-tab-punkt')
    await page.getByTestId('tabs.feed').click()
    await expect(page.getByTestId('feed.screen')).toHaveAttribute('data-status', 'ready')
    await expect(page.getByTestId('feed.pinned')).toBeVisible()
    await page.waitForTimeout(600)
    await shot('1-feed')
    await page.getByTestId('feed.post').first().getByTestId('feed.react').click()
    await page.waitForTimeout(500)
    await shot('2-reaktion')
    await page.keyboard.press('Escape')
    await page.getByTestId('feed.filter.friends').click()
    await page.waitForTimeout(600)
    await shot('3-nur-freunde')
    await page.getByTestId('feed.filter.all').click()
    await page.getByTestId('feed.compose').click()
    await page.getByTestId('feed.composerText').fill('Hallo ihr Lieben, ich bin Ida aus Dresden und war bei Volume 3 dabei. Wer liest gerade was Schönes?')
    await page.waitForTimeout(600)
    await shot('4-verfassen')
    await page.getByTestId('feed.composer.cancel').click()
    await page.waitForTimeout(500)
    // her own post: Berit's friend-only one has „bearbeitet“
    await page.getByTestId('feed.post').filter({ hasText: 'Effi Briest' }).getByTestId('feed.menu').click()
    await page.waitForTimeout(500)
    await shot('5-menue-mitglied')
    await context.close()

    // Nina, the Orga: the menu with pin / hide / delete.
    const orgaContext = await browser.newContext({ ...test.info().project.use })
    const orgaPage = await orgaContext.newPage()
    await setTheme(orgaPage, theme)
    await signInWithSession(orgaPage, nina)
    await orgaPage.goto('/feed')
    await expect(orgaPage.getByTestId('feed.screen')).toHaveAttribute('data-status', 'ready')
    await orgaPage.getByTestId('feed.post').filter({ hasText: 'Sonntag, Regen' }).getByTestId('feed.menu').click()
    await orgaPage.waitForTimeout(500)
    await orgaPage.screenshot({ path: join(OUT, `6-menue-orga-${theme}.png`) })
    await orgaPage.getByTestId('feed.menuSheet.cancel').click()
    await orgaPage.waitForTimeout(400)
    const [{ id: reportId }] = await sql<{ id: string }>('select id from public.reports where post_id = $1', [claras])
    await orgaPage.goto(`/orga/meldungen/${reportId}`)
    await expect(orgaPage.getByTestId('orgaReport.post')).toBeVisible()
    await orgaPage.waitForTimeout(500)
    await orgaPage.screenshot({ path: join(OUT, `7-meldung-beitrag-${theme}.png`) })
    await orgaContext.close()

    // Dana: her hidden post, and the post's own page.
    const danaContext = await browser.newContext({ ...test.info().project.use })
    const danaPage = await danaContext.newPage()
    await setTheme(danaPage, theme)
    await signInWithSession(danaPage, dana)
    await danaPage.goto('/feed')
    await expect(danaPage.getByTestId('feed.screen')).toHaveAttribute('data-status', 'ready')
    await danaPage.getByTestId('feed.post').filter({ hasText: 'ausgeblendet hat' }).scrollIntoViewIfNeeded()
    await danaPage.waitForTimeout(400)
    await danaPage.screenshot({ path: join(OUT, `8-ausgeblendet-${theme}.png`) })
    await danaPage.goto(`/feed/${berits}`)
    await danaContext.close()

    const detailContext = await browser.newContext({ ...test.info().project.use })
    const detailPage = await detailContext.newPage()
    await setTheme(detailPage, theme)
    await signInWithSession(detailPage, ida)
    await detailPage.goto(`/feed/${berits}`)
    await expect(detailPage.getByTestId('feed.detail')).toHaveAttribute('data-status', 'ready')
    await detailPage.waitForTimeout(500)
    await detailPage.screenshot({ path: join(OUT, `9-beitrag-${theme}.png`) })
    await detailContext.close()
  }
})

// ------------------------------------------------------------- comments (r10-feed-f2)

test('feed comment shots', async ({ browser }) => {
  test.setTimeout(240_000)
  const [ida, nina, berit, clara, dana] = await Promise.all([
    signUpMember('Ida Brandt'),
    signUpMember('Nina Sommer'),
    signUpMember('Berit Kaiser'),
    signUpMember('Clara Wagner'),
    signUpMember('Dana Lang'),
  ])
  for (const m of [ida, nina, berit, clara, dana]) await completeMember(m)
  await connectMembers(ida, berit)
  await sql(`update public.accounts set role = 'admin' where id = $1`, [nina.id])

  const posted = await createFeed(berit.client).create(newPostId(), 'all', 'Wer hat Lust, im November „Effi Briest“ zusammen zu lesen? Zwei Kapitel pro Woche, sonntags tauschen wir uns aus.')
  const post = posted.data!.id
  await sql(`update public.feed_posts set created_at = ${ago(3)} where id = $1`, [post])
  await createFeed(clara.client).react(post, clara.id, '🔥')
  await createFeed(dana.client).react(post, dana.id, '❤️')

  const say = async (m: typeof ida, body: string, reply?: { parentId: string; replyToId: string | null }) => {
    const c = await createFeed(m.client).comment(post, newPostId(), body, reply ?? null)
    if (c.error) throw new Error(c.error)
    return c.data
  }
  const at = (id: string, minutes: number) => sql(`update public.feed_comments set created_at = now() - interval '${minutes} minutes' where id = $1`, [id])
  const anna = await say(clara, 'Ich bin dabei! Hab es seit der Schule nicht mehr gelesen.')
  await at(anna, 120)
  const r1 = await say(berit, '@Clara Wie schön, dann sind wir schon drei.', { parentId: anna, replyToId: anna })
  await at(r1, 110)
  const r2 = await say(dana, '@Berit Ich lese mit, aber nur das Hörbuch.', { parentId: anna, replyToId: r1 })
  await at(r2, 100)
  const r3 = await say(ida, 'Dann sind wir vier!', { parentId: anna, replyToId: null })
  await at(r3, 95)
  const gone = await say(dana, 'Gibt es eine Ausgabe, die ihr empfehlt?')
  await at(gone, 90)
  const reply = await say(berit, 'Die Reclam-Ausgabe ist völlig in Ordnung.', { parentId: gone, replyToId: null })
  await at(reply, 80)
  await createFeed(dana.client).removeComment(gone)
  const mine = await say(ida, 'Sonntags passt mir gut, sagen wir 18 Uhr?')
  await at(mine, 40)
  await createFeed(ida.client).editComment(mine, 'Sonntags passt mir gut, sagen wir um 18 Uhr?')
  const spam = await say(clara, 'Günstig lesen: www.beispiel.example')
  await at(spam, 20)
  await createFeed(dana.client).reportComment(spam, { reason: 'spam', note: 'Das sieht nach Werbung aus.' })

  for (const theme of ['papier', 'blau'] as const) {
    const ctx = await browser.newContext({ ...test.info().project.use })
    const page = await ctx.newPage()
    await setTheme(page, theme)
    await signInWithSession(page, ida)
    await page.goto('/feed')
    await expect(page.getByTestId('feed.screen')).toHaveAttribute('data-status', 'ready')
    await page.waitForTimeout(500)
    await page.screenshot({ path: join(OUT, `10-feed-zaehler-${theme}.png`) })
    await page.getByTestId('feed.post').filter({ hasText: 'Effi Briest' }).getByTestId('feed.open').click()
    await expect(page.getByTestId('feed.comments')).toHaveAttribute('data-status', 'ready')
    await page.waitForTimeout(600)
    await page.screenshot({ path: join(OUT, `11-kommentare-${theme}.png`) })
    await page.getByTestId('feed.moreReplies').first().click()
    await page.getByTestId('feed.commentReply').nth(1).click()
    await page.getByTestId('feed.comment.input').type(' Ich bringe Kuchen mit', { delay: 10 })
    await page.waitForTimeout(500)
    await page.screenshot({ path: join(OUT, `12-antwort-${theme}.png`) })
    await page.getByTestId('feed.comment.noteClose').click()
    await page.getByTestId('feed.commentMenu').last().click()
    await page.waitForTimeout(500)
    await page.screenshot({ path: join(OUT, `13-kommentar-menue-${theme}.png`) })
    await ctx.close()

    const orga = await browser.newContext({ ...test.info().project.use })
    const op = await orga.newPage()
    await setTheme(op, theme)
    await signInWithSession(op, nina)
    await op.goto(`/feed/${post}`)
    await expect(op.getByTestId('feed.comments')).toHaveAttribute('data-status', 'ready')
    await op.locator('[data-comment-id]').filter({ hasText: 'Günstig lesen' }).getByTestId('feed.commentMenu').click()
    await op.waitForTimeout(500)
    await op.screenshot({ path: join(OUT, `14-kommentar-menue-orga-${theme}.png`) })
    const [{ id: reportId }] = await sql<{ id: string }>('select id from public.reports where comment_id = $1', [spam])
    await op.goto(`/orga/meldungen/${reportId}`)
    await expect(op.getByTestId('orgaReport.comment')).toBeVisible()
    await op.waitForTimeout(500)
    await op.screenshot({ path: join(OUT, `15-meldung-kommentar-${theme}.png`) })
    await orga.close()

    const set = await browser.newContext({ ...test.info().project.use })
    const sp = await set.newPage()
    await setTheme(sp, theme)
    await signInWithSession(sp, ida)
    await sp.goto('/profil/einstellungen')
    await expect(sp.getByTestId('settings.notifications')).toHaveAttribute('data-status', 'ready')
    await sp.getByTestId('settings.feedPrefs').scrollIntoViewIfNeeded()
    await sp.waitForTimeout(500)
    await sp.screenshot({ path: join(OUT, `16-einstellungen-feed-${theme}.png`) })
    await set.close()
  }
})
