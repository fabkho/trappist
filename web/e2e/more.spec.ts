import { mkdirSync } from 'node:fs'
import { devices, expect, test, type Locator, type Page } from '@playwright/test'
import { createProfile } from '../app/data/profile'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { connectMembers } from '../tests/support/conversation'
import { sql } from '../tests/support/stack'
import { signInWithSession } from './support/session'
import { signUpThroughScreens, stubGeoapify } from './support/wizard'

/**
 * "Mehr über dich" (SPEC.md §4.2; docs/parity.md): the optional last wizard
 * step, the same section in Profil bearbeiten, and who sees what on the member
 * sheet — the public fields for everybody who may see her, Instagram and
 * Goodreads/READO only for a member she is connected with. With
 * `MORE_SHOTS=<dir>` the flows leave screenshots there.
 */

async function shot(page: Page, name: string, focus?: Locator) {
  const dir = process.env.MORE_SHOTS
  if (!dir) return
  mkdirSync(dir, { recursive: true })
  await page.addStyleTag({ content: '#nuxt-devtools-container { display: none !important; }' })
  if (focus) await focus.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${dir}/${name}.png` })
}

async function step(page: Page, name: string) {
  await expect(page).toHaveURL(new RegExp(`/profil/assistent/${name}$`))
  if (name !== 'done')
    await expect(page.locator(`[data-testid="wizard.content"][data-step="${name}"]`)).toBeVisible()
}

/** Her stored fields, over SQL: the screens' claims checked at the source. */
async function moreOf(id: string) {
  const [row] = await sql<{
    top_screens: string[] | null
    reading_language: string | null
    drinks: string[] | null
    drink_other: string | null
    emojis: string[] | null
    hobbies: string[] | null
    instagram: string | null
    goodreads: string | null
  }>(
    `select p.top_screens, p.reading_language, p.drinks, p.drink_other, p.emojis, p.hobbies, h.instagram, h.goodreads
       from public.profiles p left join public.profile_handles h on h.profile_id = p.id where p.id = $1`,
    [id],
  )
  return row!
}

/** A member through the wizard's required steps, standing on "Mehr über dich". */
async function toMore(page: Page, prefix: string) {
  await stubGeoapify(page)
  const email = await signUpThroughScreens(page, prefix)
  await page.goto('/profil/assistent')
  await step(page, 'about')
  await page.getByTestId('wizardAbout.name').fill('Mona Mehr')
  await page.getByTestId('wizardAbout.birthDate').fill('1989-03-03')
  await page.getByTestId('wizardAbout.city').fill('Freib')
  await page.getByTestId('wizardAbout.cityResult').filter({ hasText: 'Freiburg im Breisgau' }).click()
  await page.getByTestId('wizard.next').click()
  await step(page, 'photo')
  await page.getByTestId('wizard.tertiary').click()
  await step(page, 'weekends-genre')
  await page.getByTestId('wizardWeekends.genre.lyrik').click()
  await page.getByTestId('wizard.next').click()
  await step(page, 'top')
  await page.getByTestId('wizardTop.title').first().fill('Middlemarch')
  await page.getByTestId('wizard.next').click()
  await step(page, 'hate')
  await page.getByTestId('wizard.tertiary').click()
  await step(page, 'bio')
  await page.getByTestId('wizard.tertiary').click()
  await step(page, 'more')
  const [row] = await sql<{ id: string }>('select id from auth.users where email = $1', [email])
  return row!.id
}

test('the wizard\'s last step filled: every field, then her profile shows it', async ({ page }) => {
  const id = await toMore(page, 'e2e-more-fill')
  await expect(page.getByTestId('wizard.title')).toHaveText('Mehr über dich')
  await shot(page, 'wizard-mehr-oben')

  await page.getByTestId('wizardMore.screen').nth(0).fill('Gilmore Girls')
  await page.getByTestId('wizardMore.screen').nth(1).fill('Normal People')
  await page.getByTestId('wizardMore.sub.title').nth(0).fill('Der Zauberberg')
  await page.getByTestId('wizardMore.sub.author').nth(0).fill('Thomas Mann')
  await page.getByTestId('wizardMore.language.de').click()
  await page.getByTestId('wizardMore.drink.kaffee').click()
  await page.getByTestId('wizardMore.drink.tee').click()
  await page.getByTestId('wizardMore.drink.matcha').click()
  // A fourth drink changes nothing and says so.
  await page.getByTestId('wizardMore.drink.red-bull').click()
  await expect(page.getByTestId('wizardMore.drinksHint')).toHaveText('Höchstens drei Drinks.')
  await expect(page.getByTestId('wizardMore.drink.red-bull')).toHaveAttribute('aria-pressed', 'false')
  await page.getByTestId('wizardMore.emojis').fill('🌿📚✨')
  for (const key of ['wandern', 'backen', 'andere']) await page.getByTestId(`wizardMore.hobby.${key}`).click()
  await page.getByTestId('wizardMore.hobbyOther').fill('Podcasts')
  await page.getByTestId('wizardMore.instagram').fill('mona liest')
  await page.getByTestId('wizard.next').click()
  await expect(page.getByTestId('wizardMore.instagramError')).toHaveText(
    'Das ist kein Instagram-Name. Erlaubt sind Buchstaben, Ziffern, Punkt und Unterstrich, bis zu 30 Zeichen.',
  )
  await page.getByTestId('wizardMore.instagram').fill('@Mona.Liest')
  await page.getByTestId('wizardMore.goodreads').fill('Mona M.')
  await shot(page, 'wizard-mehr-unten', page.getByTestId('wizardMore.goodreads'))
  await page.getByTestId('wizard.next').click()

  await step(page, 'done')
  expect(await moreOf(id)).toEqual({
    top_screens: ['Gilmore Girls', 'Normal People'],
    reading_language: 'de',
    drinks: ['kaffee', 'tee', 'matcha'],
    drink_other: null,
    emojis: ['🌿', '📚', '✨'],
    hobbies: ['wandern', 'backen', 'andere'],
    instagram: 'mona.liest',
    goodreads: 'Mona M.',
  })

  await page.goto('/profil')
  await expect(page.getByTestId('profile.screen')).toHaveText(['Gilmore Girls', 'Normal People'])
  await expect(page.getByTestId('profile.sub')).toContainText('Der Zauberberg — Thomas Mann')
  await expect(page.getByTestId('profile.readingLanguage')).toContainText('Deutsch')
  await expect(page.getByTestId('profile.drink')).toHaveText(['Kaffee', 'Tee', 'Matcha'])
  await expect(page.getByTestId('profile.hobby')).toHaveText(['Wandern', 'Backen', 'Podcasts'])
  await expect(page.getByTestId('profile.instagram')).toHaveAttribute('href', 'https://instagram.com/mona.liest')
  await shot(page, 'profil-mehr', page.getByTestId('profile.emojis'))
  await shot(page, 'profil-mehr-online', page.getByTestId('profile.online'))
})

test('the wizard\'s last step skipped: the profile completes without any of it', async ({ page }) => {
  const id = await toMore(page, 'e2e-more-skip')
  await page.getByTestId('wizardMore.emojis').fill('📚')
  // "Überspringen" leaves the step as it is: nothing of it is sent.
  await page.getByTestId('wizard.tertiary').click()
  await step(page, 'done')
  const [row] = await sql<{ completed_at: Date | null }>('select completed_at from public.profiles where id = $1', [id])
  expect(row!.completed_at).not.toBeNull()
  expect((await moreOf(id)).emojis).toBeNull()
  await page.goto('/profil')
  await expect(page.getByTestId('profile.emojis')).toHaveCount(0)
  await expect(page.getByTestId('profile.online')).toHaveCount(0)
})

test('Profil bearbeiten: "Mehr über dich" filled in later, changed and emptied', async ({ page }) => {
  const member = await signUpMember('Edda Später')
  await completeMember(member)
  await signInWithSession(page, member)

  await page.goto('/profil/bearbeiten')
  await expect(page.getByTestId('profileEdit.more')).toContainText('Mehr über dich')
  await expect(page.getByTestId('profileEdit.more')).toContainText('Noch leer')
  await page.getByTestId('profileEdit.more').click()
  await expect(page).toHaveURL(/\/profil\/bearbeiten\/more$/)
  await expect(page.getByTestId('wizard.next')).toHaveText('Speichern')
  await page.getByTestId('wizardMore.emojis').fill('🐈 📖')
  await page.getByTestId('wizardMore.language.en').click()
  await page.getByTestId('wizardMore.instagram').fill('edda.liest')
  await page.getByTestId('wizard.next').click()
  await expect(page).toHaveURL(/\/profil$/)
  // Shown at once, stored in the background.
  await expect(page.getByTestId('profile.emoji')).toHaveText(['🐈', '📖'])
  await expect(page.getByTestId('profile.readingLanguage')).toContainText('Englisch')
  await expect.poll(async () => (await moreOf(member.id)).instagram).toBe('edda.liest')

  await page.goto('/profil/bearbeiten')
  await expect(page.getByTestId('profileEdit.more')).toContainText('🐈📖 · 3 Angaben')
  await page.goto('/profil/bearbeiten/more')
  await expect(page.getByTestId('wizardMore.emojis')).toHaveValue('🐈 📖')
  await page.getByTestId('wizardMore.language.en').click()
  await page.getByTestId('wizardMore.emojis').fill('')
  await page.getByTestId('wizardMore.instagram').fill('')
  await page.getByTestId('wizard.next').click()
  await expect(page).toHaveURL(/\/profil$/)
  await expect(page.getByTestId('profile.emojis')).toHaveCount(0)
  await expect.poll(async () => moreOf(member.id)).toMatchObject({ emojis: null, reading_language: null, instagram: null })
})

test('a connected member sees Instagram and Goodreads/READO, one who is not does not', async ({ browser }) => {
  const berit = await signUpMember('Berit Beispiel')
  const ida = await signUpMember('Ida Verbunden')
  const nora = await signUpMember('Nora Fremd')
  for (const m of [berit, ida, nora]) await completeMember(m)
  const saved = await createProfile(berit.client).saveMore({
    screens: ['Fleabag', 'Arcane'],
    subBooks: [{ title: 'Ulysses', author: 'James Joyce' }],
    readingLanguage: 'mixed',
    drinks: ['tee'],
    drinkOther: null,
    emojis: ['🌊', '📚'],
    hobbies: ['schwimmen', 'reisen'],
    hobbyOther: null,
    instagram: '@berit.liest',
    goodreads: 'Berit B.',
  })
  expect(saved.error).toBeNull()
  await connectMembers(ida, berit)

  async function sheetFor(viewer: Member) {
    const context = await browser.newContext({ ...devices['iPhone 15'], baseURL: test.info().project.use.baseURL })
    const page = await context.newPage()
    await signInWithSession(page, viewer)
    await page.goto(`/karte?mitglied=${berit.id}`)
    const sheet = page.getByTestId('member.sheet')
    await expect(sheet.getByTestId('member.name')).toHaveText('Berit Beispiel')
    await page.getByTestId('member.grabber').click()
    await expect(sheet).toHaveAttribute('data-detent', 'large')
    return { page, sheet, context }
  }

  const connected = await sheetFor(ida)
  await expect(connected.sheet.getByTestId('profile.emoji')).toHaveText(['🌊', '📚'])
  await expect(connected.sheet.getByTestId('profile.instagram')).toHaveText('@berit.liest')
  await expect(connected.sheet.getByTestId('profile.instagram')).toHaveAttribute('href', 'https://instagram.com/berit.liest')
  await expect(connected.sheet.getByTestId('profile.goodreads')).toHaveText('Berit B.')
  // Hers, not her own profile: no line about who sees it.
  await expect(connected.sheet.getByTestId('profile.onlineNote')).toHaveCount(0)
  await shot(connected.page, 'sheet-verbunden', connected.sheet.getByTestId('profile.online'))
  await connected.context.close()

  const stranger = await sheetFor(nora)
  await expect(stranger.sheet.getByTestId('profile.emoji')).toHaveText(['🌊', '📚'])
  await expect(stranger.sheet.getByTestId('profile.screen')).toHaveText(['Fleabag', 'Arcane'])
  await expect(stranger.sheet.getByTestId('profile.online')).toHaveCount(0)
  await expect(stranger.sheet).not.toContainText('berit.liest')
  await shot(stranger.page, 'sheet-nicht-verbunden', stranger.sheet.getByTestId('profile.hobbies'))
  await stranger.context.close()
})
