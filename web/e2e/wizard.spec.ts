import { expect, test, type Page } from '@playwright/test'
import { ageFrom } from '../app/data/profile'
import {
  avatarObject,
  booksOf,
  createNamedWeekend,
  landscapePng,
  profileOf,
  signUpThroughScreens,
  stubGeoapify,
  screensOf,
  enterBook,
  enterBooks,
  THREE_BOOKS,
} from './support/wizard'
import { ownPin } from './support/karte'
import { ARCANE, FLEABAG, pickScreen, stubScreens, typeScreen } from './support/screens'

/**
 * The profile wizard on a phone, against the real stack (#7, #8, #9): a member
 * who has just signed up walks every step, leaves halfway and comes back,
 * gets told what is missing, and later edits a section of her complete
 * profile. The city search is answered locally (`stubGeoapify`); everything
 * else is the database's word. Saving happens behind her back (the save queue);
 * wizard-optimistic.spec.ts looks at that on its own. Two journeys: walk every step,
 * and skip every step but „Über dich“, then finish the profile from the card on Mein Profil.
 * What an empty step says and the minimums of a complete profile are rules
 * (tests/profile-rules.test.ts, tests/profile.test.ts).
 */

/** On `name`, and its form is in (the slide-through has finished), so taps reach it. */
async function step(page: Page, name: string) {
  await expect(page).toHaveURL(new RegExp(`/profil/assistent/${name}$`))
  if (name !== 'done')
    await expect(page.locator(`[data-testid="wizard.content"][data-step="${name}"]`)).toBeVisible()
}

/** The birthday „Über dich“ is filled with. Her age follows the calendar from it, never the year alone. */
const BIRTH_DATE = '1990-06-15'

async function fillAbout(page: Page) {
  await page.getByTestId('wizardAbout.name').fill('Ida Testerin')
  await page.getByTestId('wizardAbout.birthDate').fill(BIRTH_DATE)
  await page.getByTestId('wizardAbout.city').fill('Freib')
  // Geoapify's answer, named as its free plan asks.
  await expect(page.getByTestId('wizardAbout.attribution')).toHaveText(
    'Ortssuche: © Geoapify · © OpenStreetMap',
  )
  await page
    .getByTestId('wizardAbout.cityResult')
    .filter({ hasText: 'Freiburg im Breisgau' })
    .click()
  await expect(page.getByTestId('wizardAbout.city')).toHaveValue('Freiburg im Breisgau')
}

/** A square picture picked, cropped and confirmed on the photo step. */
async function pickPhoto(page: Page) {
  await page.getByTestId('wizardPhoto.file').setInputFiles(landscapePng())
  await expect(page.getByTestId('wizardCrop.dialog')).toBeVisible()
  await page.getByTestId('wizardCrop.confirm').click()
  await expect(page.getByTestId('wizardCrop.dialog')).toHaveCount(0)
  await expect(page.getByTestId('wizardPhoto.photo')).toBeVisible()
}

test('a new member walks every step and her profile is complete', async ({ page }) => {
  const geoapify = await stubGeoapify(page)
  const screens = await stubScreens(page)
  const weekend = await createNamedWeekend()
  // Her code belongs to that weekend: she has it before the wizard opens.
  const email = await signUpThroughScreens(page, 'e2e-wizard', { weekendId: weekend.id })

  // The gate's address: it picks up where she is, which is the start.
  await page.goto('/profil/assistent')
  await step(page, 'about')
  await expect(page.getByTestId('wizard.progress')).toHaveText('Schritt 1 von 7')
  await expect(page.getByTestId('wizard.back')).toHaveCount(0)

  // 1 Über dich: the age follows her birthday, not the calendar year alone (the hint and the card at
  // the end count it with `ageFrom`, the rule the screens use), and the city is a picked search result.
  await fillAbout(page)
  const age = ageFrom(BIRTH_DATE)
  await expect(page.getByText(`Damit bist du ${age}.`)).toBeVisible()
  expect(geoapify.at(-1)).toBe('Freib')
  await expect(page.getByTestId('wizardAbout.cityResult')).toHaveCount(0)
  await expect(page.getByTestId('wizard.tertiary')).toHaveCount(0)
  await page.getByTestId('wizard.next').click()

  // 2 Foto: the profile exists already (name, birthday and city are all it asks for); from here on
  // everything is a bonus, with nothing to go back to.
  await step(page, 'photo')
  expect((await profileOf(email)).completed_at).not.toBeNull()
  await expect(page.getByTestId('wizard.back')).toHaveCount(0)
  await expect(page.getByTestId('wizard.tertiary')).toHaveText('Überspringen')

  // 2 Foto: the initials stand in until a picture is picked, cropped and saved.
  await step(page, 'photo')
  await expect(page.getByTestId('wizard.progress')).toHaveText('Schritt 2 von 7')
  await expect(page.getByTestId('wizardPhoto.initials')).toHaveText('IT')
  await expect(page.getByTestId('wizard.next')).toHaveText('Foto wählen')
  await page.getByTestId('wizardPhoto.file').setInputFiles(landscapePng())
  await expect(page.getByTestId('wizardCrop.dialog')).toBeVisible()
  // Escape leaves the crop like "Abbrechen"; the same picture can be picked again.
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('wizardCrop.dialog')).toHaveCount(0)
  await expect(page.getByTestId('wizardPhoto.initials')).toBeVisible()
  await page.getByTestId('wizardPhoto.file').setInputFiles(landscapePng())
  await expect(page.getByTestId('wizardCrop.dialog')).toBeVisible()
  await page.getByTestId('wizardCrop.zoomIn').click()
  const area = (await page.getByTestId('wizardCrop.area').boundingBox())!
  await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2)
  await page.mouse.down()
  await page.mouse.move(area.x + area.width / 2 + 40, area.y + area.height / 2 + 20, { steps: 5 })
  await page.mouse.up()
  await page.getByTestId('wizardCrop.confirm').click()
  await expect(page.getByTestId('wizardCrop.dialog')).toHaveCount(0)
  await expect(page.getByTestId('wizardPhoto.photo')).toBeVisible()
  await expect(page.getByTestId('wizard.next')).toHaveText('Weiter')
  await page.getByTestId('wizard.next').click()

  // 3 Genres: no Volumes here (hers come with her invite code and stand on her profile), and no limit:
  // any number of them, skipped if she likes.
  await step(page, 'weekends-genre')
  await expect(page.getByTestId('wizard.title')).toHaveText('Deine Genres')
  await expect(page.getByTestId('wizard.tertiary')).toHaveText('Überspringen')
  await expect(page.getByTestId('wizardWeekends.weekend')).toHaveCount(0)
  await expect(page.getByTestId('wizardGenres.genreHint')).toHaveText('So viele, wie du magst')
  await page.getByTestId('wizardGenres.genre.klassiker').click()
  await page.getByTestId('wizardGenres.genre.andere').click()
  await expect(page.getByTestId('wizardGenres.other')).toBeFocused()
  await page.getByTestId('wizardGenres.other').fill('Graphic Novels')
  await page.getByTestId('wizardGenres.genre.lyrik').click()
  const fourth = page.getByTestId('wizardGenres.genre.romance')
  await fourth.click()
  await expect(fourth).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('wizardGenres.genreError')).toHaveCount(0)
  await expect(
    page.locator('[data-testid^="wizardGenres.genre."][aria-pressed="true"]'),
  ).toHaveCount(4)
  // Letting one go is as easy.
  await fourth.click()
  await expect(fourth).toHaveAttribute('aria-pressed', 'false')
  await page.getByTestId('wizard.next').click()

  // 4 Lieblingsbücher: three places, and none of them is asked for (the hint counts the empties).
  await step(page, 'top')
  await expect(page.getByTestId('wizard.tertiary')).toHaveText('Überspringen')
  await enterBook(page, 'wizardTop.title', 0, 'Die Unendlichkeit in einer Stunde')
  await enterBook(page, 'wizardTop.title', 1, 'Die Wand')
  await expect(page.getByTestId('wizardTop.need')).toHaveText('Noch 1 Lieblingsbuch')
  await enterBook(page, 'wizardTop.title', 2, 'Stoner')
  await expect(page.getByTestId('wizardTop.need')).toHaveCount(0)
  // The fourth place comes with „Buch hinzufügen“, and goes again with its ✕.
  await page.getByTestId('wizardTop.add').click()
  await page.getByTestId('wizardTop.titleQuery').fill('Emma')
  await page.getByTestId('wizardTop.titleQuery').press('Enter')
  await expect(page.getByTestId('wizardTop.count')).toHaveText('4 von 10')
  await page.getByTestId('wizardTop.remove').nth(3).click()
  await expect(page.getByTestId('wizardTop.count')).toHaveText('3 von 10')
  await expect(page.getByTestId('wizardTop.title')).toHaveCount(3)
  await page.getByTestId('wizard.next').click()

  // 5 Hat mir nicht gefallen: optional, but she has one.
  await step(page, 'hate')
  await expect(page.getByTestId('wizard.tertiary')).toHaveText('Überspringen')
  await enterBook(page, 'wizardHate.title', 0, 'Ratgeber')
  await page.getByTestId('wizard.next').click()

  // 6 Über mich: counted as she types.
  await step(page, 'bio')
  await expect(page.getByTestId('wizard.progress')).toHaveText('Schritt 6 von 7')
  await expect(page.getByTestId('wizard.next')).toHaveText('Weiter')
  const bio = 'Ich lese langsam und doppelt.'
  await page.getByTestId('wizardBio.text').fill(bio)
  await expect(page.getByTestId('wizardBio.counter')).toHaveText(`${bio.length}/300`)
  await page.getByTestId('wizard.next').click()

  // 7 Mehr über dich: all optional; leaving it completes the profile.
  await step(page, 'more')
  await expect(page.getByTestId('wizard.progress')).toHaveText('Schritt 7 von 7')
  await expect(page.getByTestId('wizard.tertiary')).toHaveText('Überspringen')
  await expect(page.getByTestId('wizard.next')).toHaveText('Fertig')
  // Lieblings-Serien & Filme: the book lists' rows with TMDB's search behind them; two of three picked from it
  // (kind, year, poster go along), one as typed.
  await expect(page.getByTestId('wizardMore.screen.title')).toHaveCount(0)
  await pickScreen(page, 'wizardMore.screen.title', 'Fleab')
  await expect(page.getByTestId('wizardMore.screen.kind').first()).toHaveText('Serie · 2016')
  await pickScreen(page, 'wizardMore.screen.title', 'Arcan')
  await typeScreen(page, 'wizardMore.screen.title', 'Dark')
  await expect(page.getByTestId('wizardMore.screen.count')).toHaveText('3 von 10')
  await enterBook(page, 'wizardMore.sub.title', 0, 'Krieg und Frieden')
  await page.getByTestId('wizardMore.language.mixed').click()
  await expect(page.getByTestId('wizardMore.language.mixed')).toHaveAttribute('aria-checked', 'true')
  await page.getByTestId('wizardMore.drink.matcha').click()
  await page.getByTestId('wizardMore.drink.andere').click()
  await page.getByTestId('wizardMore.drinkOther').fill('Chai Latte')
  // A word is no emoji: said under the field, she stays.
  await page.getByTestId('wizardMore.emojis').fill('📚 ok')
  await page.getByTestId('wizardMore.hobby.yoga').click()
  await page.getByTestId('wizardMore.hobby.wandern').click()
  // Lese-Format, Haustiere and SuB-Höhe: chips; „Keine“ lets the animals go, a number lights its range.
  await page.getByTestId('wizardMore.format.print').click()
  await page.getByTestId('wizardMore.format.audio').click()
  await page.getByTestId('wizardMore.pet.cat').click()
  await page.getByTestId('wizardMore.pet.none').click()
  await expect(page.getByTestId('wizardMore.pet.cat')).toHaveAttribute('aria-pressed', 'false')
  await page.getByTestId('wizardMore.pet.rabbit').click()
  await expect(page.getByTestId('wizardMore.pet.none')).toHaveAttribute('aria-pressed', 'false')
  await page.getByTestId('wizardMore.subCount').fill('87')
  await expect(page.getByTestId('wizardMore.subRange.50_100')).toHaveAttribute('aria-checked', 'true')
  await page.getByTestId('wizardMore.instagram').fill('https://www.instagram.com/Ida.Liest/')
  // Goodreads is the link to her profile there: a link elsewhere is none, and a READO link has its field.
  await page.getByTestId('wizardMore.goodreads').fill('https://example.com/ida')
  await page.getByTestId('wizard.next').click()
  await expect(page.getByTestId('wizardMore.emojisError')).toHaveText('Bis zu drei verschiedene Emojis, nur Emojis.')
  await expect(page.getByTestId('wizardMore.goodreadsError')).toHaveText(
    'Das ist kein Link zu Goodreads. Trag den Link zu deinem Profil dort ein.',
  )
  // READO has a field of its own (a pasted profile address becomes the name); while it is empty it offers the
  // name given on Instagram as a chip (she types her own here, so the chip goes).
  await page.getByTestId('wizardMore.goodreads').fill('')
  await expect(page.getByTestId('wizardMore.readoChip')).toHaveText('@ida.liest übernehmen')
  await page.getByTestId('wizardMore.reado').fill('reado.app/de/profile/ida_liest')
  await expect(page.getByTestId('wizardMore.readoChip')).toHaveCount(0)
  // Every link field names its platform (mark and heading); Fable and Bookie take the link to her profile.
  for (const [platform, name] of [['goodreads', 'Goodreads'], ['reado', 'READO'], ['fable', 'Fable'], ['bookie', 'Bookie'], ['instagram', 'Instagram'], ['tiktok', 'TikTok']]) {
    await expect(page.getByTestId(`wizardMore.${platform}Heading`)).toContainText(name!)
  }
  await page.getByTestId('wizardMore.fable').fill('https://fable.co/fabler/ida-123456789?referralID=x')
  await page.getByTestId('wizardMore.bookie').fill('https://example.com/ida')
  await page.getByTestId('wizard.next').click()
  await expect(page.getByTestId('wizardMore.bookieError')).toHaveText('Das ist kein Bookie-Name. Erlaubt sind Buchstaben, Ziffern, Punkt, Unterstrich und Bindestrich, bis zu 40 Zeichen, oder der Link zu deinem Profil.')
  await page.getByTestId('wizardMore.bookie').fill('https://links.bookietheapp.de/profile/ida')
  await expect(page.getByTestId('wizardMore.bookieError')).toHaveCount(0)
  await step(page, 'more')
  await page.getByTestId('wizardMore.emojis').fill('📚 ☕ 🌿')
  await page.getByTestId('wizard.next').click()

  // Fertig: her own card, as the others will see it.
  await step(page, 'done')
  await expect(page.getByTestId('wizardDone.title')).toHaveText('Dein Profil steht')
  await expect(page.getByTestId('wizardDone.name')).toHaveText('Ida Testerin')
  await expect(page.getByTestId('wizardDone.meta')).toContainText(String(age))
  await expect(page.getByTestId('wizardDone.meta')).toContainText('Freiburg im Breisgau')
  // Her birthday as the others see it: day and month, no year.
  await expect(page.getByTestId('wizardDone.birthday')).toHaveAttribute('aria-label', 'Geburtstag 15. Juni')
  await expect(page.getByTestId('wizardDone.card').getByTestId('profile.genre')).toHaveText([
    'Klassiker',
    'Graphic Novels',
    'Lyrik',
  ])
  await expect(page.getByTestId('wizardDone.card')).toContainText(`Volume ${weekend.volume}`)
  await expect(page.getByTestId('wizardDone.card').locator('img')).toHaveAttribute(
    'src',
    /avatar\.jpg\?v=/,
  )

  // The database agrees: complete, the photo a JPEG, every answer where it belongs.
  const row = await profileOf(email)
  expect(row).toMatchObject({
    name: 'Ida Testerin',
    birth_date: '1990-06-15',
    city: 'Freiburg im Breisgau',
    genres: ['klassiker', 'andere', 'lyrik'],
    genre_other: 'Graphic Novels',
    bio,
    wizard_step: 'more',
    avatar_path: `${row.id}/avatar.jpg`,
  })
  expect(row.completed_at).not.toBeNull()
  expect(await booksOf(email, 'top')).toEqual(['Die Unendlichkeit in einer Stunde', 'Die Wand', 'Stoner'])
  expect(await booksOf(email, 'hate')).toEqual(['Ratgeber'])
  expect(await screensOf(email)).toEqual([
    { title: 'Fleabag', kind: 'tv', tmdb_id: FLEABAG.tmdb_id, year: 2016 },
    { title: 'Arcane', kind: 'tv', tmdb_id: ARCANE.tmdb_id, year: 2021 },
    { title: 'Dark', kind: null, tmdb_id: null, year: null },
  ])
  // The picked entries' posters were handed to our server to keep; the typed title has none.
  expect(screens.kept).toEqual([FLEABAG.poster, ARCANE.poster])
  const photo = await avatarObject(row.id)
  expect(photo?.mimetype).toBe('image/jpeg')
  expect(photo!.size).toBeGreaterThan(0)
  expect(photo!.size).toBeLessThan(2 * 1024 * 1024)

  // The way back in now leads to the end, and the end to the map.
  await page.goto('/profil/assistent')
  await step(page, 'done')
  await page.getByTestId('wizardDone.toMap').click()
  await expect(page).toHaveURL(/\/karte$/)

  // The whole way in, end to end: the gate is open without a reload, and the profile tab shows what
  // the wizard saved.
  await expect(ownPin(page)).toBeVisible()
  await expect(page.getByTestId('locked.karte')).toHaveCount(0)
  await expect(page.getByTestId('tabs.karteLocked')).toHaveCount(0)
  await expect(page.getByTestId('tabs.inboxLocked')).toHaveCount(0)
  await page.getByTestId('tabs.profil').click()
  await expect(page).toHaveURL(/\/profil$/)
  await expect(page.getByText('Ida Testerin')).toBeVisible()
  await expect(page.getByTestId('profile.meta')).toContainText('Freiburg im Breisgau')
  // Her photo is a button: a tap shows it large, Esc closes it.
  await page.getByTestId('profile.photoButton').click()
  await expect(page.getByTestId('profile.viewerImage')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('profile.viewer')).toHaveCount(0)
  await expect(page.getByTestId('profile.genre')).toHaveText(['Klassiker', 'Graphic Novels', 'Lyrik'])
  // Her books in piles: the Lieblingsbücher, the SuB-Leichen (with what a SuB is).
  await expect(page.getByTestId('profile.top').first()).toContainText('Die Unendlichkeit in einer Stunde')
  // "Mehr über dich" on her own profile; the handles with who sees them.
  await expect(page.getByTestId('profile.screen')).toContainText(['Fleabag', 'Arcane', 'Dark'])
  await expect(page.getByTestId('profile.sub')).toContainText('Krieg und Frieden')
  await expect(page.getByTestId('profile.subHint')).toHaveText('Gekauft, aber noch nicht gelesen.')
  await expect(page.getByTestId('profile.readingLanguage')).toHaveText('auf Deutsch & Englisch')
  await expect(page.getByTestId('profile.emoji')).toHaveText(['📚', '☕', '🌿'])
  await expect(page.getByTestId('profile.drink')).toHaveText(['Matcha', 'Chai Latte'])
  await expect(page.getByTestId('profile.hobby')).toHaveText(['Yoga', 'Wandern'])
  await expect(page.getByTestId('profile.format')).toHaveText(['Print/Buch', 'Hörbuch'])
  await expect(page.getByTestId('profile.subSize')).toHaveText('87 ungelesene Bücher')
  await expect(page.getByTestId('profile.pet')).toHaveText(['🐰 Kaninchen'])
  // Online: one row per link, the whole row a link out (label, @name, ↗).
  await expect(page.getByTestId('profile.online')).toBeVisible()
  await expect(page.getByTestId('profile.instagram')).toContainText('@ida.liest')
  await expect(page.getByTestId('profile.instagram')).toHaveAttribute('href', 'https://instagram.com/ida.liest')
  // The READO link she gave in the one box is stored as her READO name and shown as a link to her profile there.
  await expect(page.getByTestId('profile.reado')).toContainText('@ida_liest')
  await expect(page.getByTestId('profile.reado')).toHaveAttribute('href', 'https://reado.app/de/profile/ida_liest')
  await expect(page.getByTestId('profile.reado')).toHaveAttribute('target', '_blank')
  await expect(page.getByTestId('profile.goodreads')).toHaveCount(0)
})

test('every step but Über dich can be skipped, and Profil vervollständigen resumes the wizard', async ({ page }) => {
  await stubGeoapify(page)
  // Signed up with a code of the Orga's: no weekend, and none needed.
  const email = await signUpThroughScreens(page, 'e2e-resume')

  await page.goto('/profil/assistent')
  await step(page, 'about')
  await fillAbout(page)
  await page.getByTestId('wizard.next').click()

  // The profile exists after Über dich: the gate is open before the next step is answered.
  await step(page, 'photo')
  expect((await profileOf(email)).completed_at).not.toBeNull()
  await page.goto('/karte')
  await expect(page.getByTestId('locked.karte')).toHaveCount(0)
  await page.goto('/profil/assistent/photo')
  await step(page, 'photo')

  // Every other step is skipped, the way through to the end.
  for (const name of ['photo', 'weekends-genre', 'top', 'hate', 'bio', 'more']) {
    await step(page, name)
    await expect(page.getByTestId('wizard.tertiary')).toHaveText('Überspringen')
    await page.getByTestId('wizard.tertiary').click()
  }
  await step(page, 'done')
  const skipped = await profileOf(email)
  expect(skipped).toMatchObject({ wizard_step: 'more', genres: null, avatar_path: null, bio: null })
  expect(await booksOf(email, 'top')).toEqual([])

  // Mein Profil asks for what she skipped, calmly, in the order of the wizard.
  await page.getByTestId('wizardDone.toMap').click()
  await expect(page).toHaveURL(/\/karte$/)
  await page.getByTestId('tabs.profil').click()
  await expect(page.getByTestId('profile.completion')).toBeVisible()
  await expect(page.getByTestId('profile.completionMissing')).toHaveText(
    'Foto, Genres, Lieblingsbücher und Über mich fehlen noch.',
  )

  // It leads into the wizard at the first of them, with nothing to go back to.
  await page.getByTestId('profile.completionAction').click()
  await step(page, 'photo')
  await expect(page.getByTestId('wizard.back')).toHaveCount(0)
  await pickPhoto(page)
  await page.getByTestId('wizard.next').click()
  await step(page, 'weekends-genre')
  await page.getByTestId('wizardGenres.genre.klassiker').click()
  await page.getByTestId('wizard.next').click()
  await step(page, 'top')
  await enterBooks(page, 'wizardTop.title', THREE_BOOKS)
  await page.getByTestId('wizard.next').click()
  await step(page, 'hate')
  await page.getByTestId('wizard.tertiary').click()
  await step(page, 'bio')
  await page.getByTestId('wizardBio.text').fill('Ich lese langsam und doppelt.')
  await page.getByTestId('wizard.next').click()
  await step(page, 'more')
  await page.getByTestId('wizard.tertiary').click()
  await step(page, 'done')
  expect((await profileOf(email)).completed_at).toEqual(skipped.completed_at)
  expect(await booksOf(email, 'top')).toEqual(THREE_BOOKS)

  // Nothing left to ask: the card is gone.
  await page.getByTestId('wizardDone.toMap').click()
  await page.getByTestId('tabs.profil').click()
  await expect(page).toHaveURL(/\/profil$/)
  await expect(page.getByTestId('profile.head')).toBeVisible()
  await expect(page.getByTestId('profile.completion')).toHaveCount(0)
})
