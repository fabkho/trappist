import { expect, test, type Page } from '@playwright/test'
import { completeMember, signUpMember } from '../tests/support/member'
import { emailCooldown } from '../tests/support/stack'
import {
  avatarObject,
  booksOf,
  createNamedWeekend,
  landscapePng,
  profileOf,
  signInThroughScreens,
  signUpThroughScreens,
  stubGeoapify,
  dropTopBooks,
} from './support/wizard'

/**
 * The profile wizard on a phone, against the real stack (#7, #8, #9): a member
 * who has just signed up walks every step, leaves halfway and comes back,
 * gets told what is missing, and later edits a section of her complete
 * profile. The city search is answered locally (`stubGeoapify`); everything
 * else is the database's word. Saving happens behind her back (the save queue);
 * wizard-optimistic.spec.ts looks at that on its own. Together with docs/parity.md ("Profil-Assistent")
 * this is the reference for a native port.
 */

/** On `name`, and its form is in (the slide-through has finished), so taps reach it. */
async function step(page: Page, name: string) {
  await expect(page).toHaveURL(new RegExp(`/profil/assistent/${name}$`))
  if (name !== 'done')
    await expect(page.locator(`[data-testid="wizard.content"][data-step="${name}"]`)).toBeVisible()
}

async function fillAbout(page: Page) {
  await page.getByTestId('wizardAbout.name').fill('Ida Testerin')
  await page.getByTestId('wizardAbout.birthDate').fill('1990-06-15')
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

test('a new member walks every step and her profile is complete', async ({ page }) => {
  const geoapify = await stubGeoapify(page)
  const weekend = await createNamedWeekend()
  // Her code belongs to that weekend: she has it before the wizard opens.
  const email = await signUpThroughScreens(page, 'e2e-wizard', { weekendId: weekend.id })

  // The gate's address: it picks up where she is, which is the start.
  await page.goto('/profil/assistent')
  await step(page, 'about')
  await expect(page.getByTestId('wizard.progress')).toHaveText('Schritt 1 von 7')
  await expect(page.getByTestId('wizard.back')).toHaveCount(0)

  // 1 Über dich: the age follows the year, the city is a picked search result.
  await fillAbout(page)
  const age = new Date().getFullYear() - 1990
  await expect(page.getByText(`Damit bist du ${age}.`)).toBeVisible()
  expect(geoapify.at(-1)).toBe('Freib')
  await expect(page.getByTestId('wizardAbout.cityResult')).toHaveCount(0)
  await page.getByTestId('wizard.next').click()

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

  // 3 Wochenenden & Genres: three of them, one of her own, and a fourth tap that only says the limit.
  await step(page, 'weekends-genre')
  // Her weekend, read-only: from her invite code, nothing to tap.
  await expect(page.getByTestId('wizardWeekends.weekend')).toHaveText([weekend.title])
  await expect(page.getByTestId('wizardWeekends.weekend').locator('button')).toHaveCount(0)
  await expect(page.getByTestId('wizardWeekends.source')).toHaveText(
    'Über deinen Einladungscode. Fehlt eins, trägt die Orga es nach.',
  )
  await expect(page.getByTestId('wizardWeekends.genreHint')).toHaveText('Bis zu drei')
  await page.getByTestId('wizardWeekends.genre.klassiker').click()
  await page.getByTestId('wizardWeekends.genre.andere').click()
  await expect(page.getByTestId('wizardWeekends.other')).toBeFocused()
  await page.getByTestId('wizardWeekends.other').fill('Graphic Novels')
  await page.getByTestId('wizardWeekends.genre.lyrik').click()
  const fourth = page.getByTestId('wizardWeekends.genre.romance')
  await fourth.click()
  await expect(fourth).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByTestId('wizardWeekends.genreHint')).toHaveText('Höchstens drei Genres.')
  await expect(page.getByTestId('wizardWeekends.genreError')).toHaveCount(0)
  await expect(
    page.locator('[data-testid^="wizardWeekends.genre."][aria-pressed="true"]'),
  ).toHaveCount(3)
  // Letting one go takes the hint back and makes room.
  await page.getByTestId('wizardWeekends.genre.lyrik').click()
  await expect(page.getByTestId('wizardWeekends.genreHint')).toHaveText('Bis zu drei')
  await fourth.click()
  await expect(fourth).toHaveAttribute('aria-pressed', 'true')
  await fourth.click()
  await expect(fourth).toHaveAttribute('aria-pressed', 'false')
  await page.getByTestId('wizardWeekends.genre.lyrik').click()
  await page.getByTestId('wizard.next').click()

  // 4 Top 3: one book is enough.
  await step(page, 'top')
  await page.getByTestId('wizardTop.title').first().fill('Die Unendlichkeit in einer Stunde')
  await page.getByTestId('wizardTop.author').first().fill('Judith Schalansky')
  await page.getByTestId('wizard.next').click()

  // 5 Nicht meins: optional, but she has one.
  await step(page, 'hate')
  await expect(page.getByTestId('wizard.tertiary')).toHaveText('Überspringen')
  await page.getByTestId('wizardHate.title').first().fill('Ratgeber')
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
  await page.getByTestId('wizardMore.screen').nth(0).fill('Fleabag')
  await page.getByTestId('wizardMore.screen').nth(1).fill('Arcane')
  await page.getByTestId('wizardMore.sub.title').first().fill('Krieg und Frieden')
  await page.getByTestId('wizardMore.sub.author').first().fill('Leo Tolstoi')
  await page.getByTestId('wizardMore.language.mixed').click()
  await expect(page.getByTestId('wizardMore.language.mixed')).toHaveAttribute('aria-checked', 'true')
  await page.getByTestId('wizardMore.drink.matcha').click()
  await page.getByTestId('wizardMore.drink.andere').click()
  await page.getByTestId('wizardMore.drinkOther').fill('Chai Latte')
  // A word is no emoji: said under the field, she stays.
  await page.getByTestId('wizardMore.emojis').fill('📚 ok')
  await page.getByTestId('wizardMore.hobby.yoga').click()
  await page.getByTestId('wizardMore.hobby.wandern').click()
  await page.getByTestId('wizardMore.instagram').fill('https://www.instagram.com/Ida.Liest/')
  await page.getByTestId('wizardMore.goodreads').fill('Ida T.')
  await page.getByTestId('wizard.next').click()
  await expect(page.getByTestId('wizardMore.emojisError')).toHaveText('Bis zu drei verschiedene Emojis, nur Emojis.')
  await step(page, 'more')
  await page.getByTestId('wizardMore.emojis').fill('📚 ☕ 🌿')
  await page.getByTestId('wizard.next').click()

  // Fertig: her own card, as the others will see it.
  await step(page, 'done')
  await expect(page.getByTestId('wizardDone.title')).toHaveText('Dein Profil steht')
  await expect(page.getByTestId('wizardDone.name')).toHaveText('Ida Testerin')
  await expect(page.getByTestId('wizardDone.ageCity')).toHaveText(`${age} · Freiburg im Breisgau`)
  await expect(page.getByTestId('wizardDone.card')).toContainText('Lieblingsgenres')
  await expect(page.getByTestId('wizardDone.genre')).toHaveText([
    'Klassiker',
    'Graphic Novels',
    'Lyrik',
  ])
  await expect(page.getByTestId('wizardDone.card')).toContainText(weekend.title)
  await expect(page.getByTestId('wizardDone.card').getByRole('img').locator('img')).toHaveAttribute(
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
  expect(await booksOf(email, 'top')).toEqual(['Die Unendlichkeit in einer Stunde'])
  expect(await booksOf(email, 'hate')).toEqual(['Ratgeber'])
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
  await expect(page.getByTestId('karte.markerMe')).toBeVisible()
  await expect(page.getByTestId('locked.karte')).toHaveCount(0)
  await expect(page.getByTestId('tabs.karteLocked')).toHaveCount(0)
  await expect(page.getByTestId('tabs.inboxLocked')).toHaveCount(0)
  await page.getByTestId('tabs.profil').click()
  await expect(page).toHaveURL(/\/profil$/)
  await expect(page.getByText('Ida Testerin')).toBeVisible()
  await expect(page.getByText('Freiburg im Breisgau')).toBeVisible()
  await expect(page.getByTestId('profile.genre')).toHaveText(['Klassiker', 'Graphic Novels', 'Lyrik'])
  await expect(page.getByText('Die Unendlichkeit in einer Stunde')).toBeVisible()
  // "Mehr über dich" on her own profile; the handles with who sees them.
  await expect(page.getByTestId('profile.screen')).toHaveText(['Fleabag', 'Arcane'])
  await expect(page.getByTestId('profile.sub')).toContainText('Krieg und Frieden — Leo Tolstoi')
  await expect(page.getByTestId('profile.readingLanguage')).toContainText('Gemischt')
  await expect(page.getByTestId('profile.emoji')).toHaveText(['📚', '☕', '🌿'])
  await expect(page.getByTestId('profile.drink')).toHaveText(['Matcha', 'Chai Latte'])
  await expect(page.getByTestId('profile.hobby')).toHaveText(['Yoga', 'Wandern'])
  await expect(page.getByTestId('profile.instagram')).toHaveText('@ida.liest')
  await expect(page.getByTestId('profile.instagram')).toHaveAttribute('href', 'https://instagram.com/ida.liest')
  await expect(page.getByTestId('profile.goodreads')).toHaveText('Ida T.')
  await expect(page.getByTestId('profile.onlineNote')).toHaveText('Nur für Mitglieder, mit denen du verbunden bist.')
})

test('leaving after step 3 resumes on step 4, and a refused completion says what is missing', async ({
  page,
}) => {
  await stubGeoapify(page)
  // Signed up with a code of the Orga's: no weekend, and none needed.
  const email = await signUpThroughScreens(page, 'e2e-resume')

  await page.goto('/profil/assistent')
  await step(page, 'about')
  await fillAbout(page)
  await page.getByTestId('wizard.next').click()

  // The photo is skipped, which counts as passing it.
  await step(page, 'photo')
  await page.getByTestId('wizard.tertiary').click()

  await step(page, 'weekends-genre')
  await expect(page.getByTestId('wizardWeekends.weekend')).toHaveCount(0)
  await expect(page.getByTestId('wizardWeekends.none')).toHaveText(
    'Noch kein Wochenende. Später kannst du im Profil den Code deines Wochenendes einlösen, oder die Orga trägt es für dich ein.',
  )
  await page.getByTestId('wizardWeekends.genre.klassiker').click()
  await page.getByTestId('wizard.next').click()
  await step(page, 'top')

  // She leaves, the app is relaunched, she comes back by the gate's address.
  await page.goto('/')
  await page.reload()
  await page.goto('/profil/assistent')
  await step(page, 'top')
  await expect(page.getByTestId('wizard.progress')).toHaveText('Schritt 4 von 7')
  // Sent in the background, before or after the relaunch.
  await expect.poll(async () => (await profileOf(email)).wizard_step).toBe('weekends-genre')

  // What she answered before is still there when she goes back.
  await page.getByTestId('wizard.back').click()
  await step(page, 'weekends-genre')
  await expect(page.getByTestId('wizardWeekends.genre.klassiker')).toHaveAttribute(
    'aria-pressed',
    'true',
  )

  // Steps ahead of where she is cannot be jumped to.
  await page.goto('/profil/assistent/bio')
  await step(page, 'top')

  // On to the end; meanwhile her favourite book is gone (another phone emptied it). The
  // database refuses to complete and the last step says what is missing.
  await page.getByTestId('wizardTop.title').first().fill('Middlemarch')
  await page.getByTestId('wizard.next').click()
  await step(page, 'hate')
  await page.getByTestId('wizard.tertiary').click()
  await step(page, 'bio')
  await page.getByTestId('wizard.tertiary').click()
  // "Mehr über dich" skipped: the last step, so skipping it completes.
  await step(page, 'more')
  await expect.poll(() => booksOf(email, 'top')).toEqual(['Middlemarch'])
  await dropTopBooks(email)
  await page.getByTestId('wizard.tertiary').click()
  await expect(page.getByTestId('wizard.missingSentence')).toHaveText(
    'Für dein Profil fehlt noch: mindestens ein Lieblingsbuch.',
  )
  await step(page, 'more')
  expect((await profileOf(email)).completed_at).toBeNull()
  await page.getByTestId('wizard.missing.top_books').click()
  await step(page, 'top')
  await expect(page.getByTestId('wizard.missing')).toHaveCount(0)
})

test('an empty required step says what is missing and stays', async ({ page }) => {
  await stubGeoapify(page)
  await signUpThroughScreens(page, 'e2e-invalid')

  // Edit mode is for complete profiles; she is sent to finish the wizard.
  await page.goto('/profil/bearbeiten')
  await step(page, 'about')

  await page.getByTestId('wizard.next').click()
  await expect(page.getByTestId('wizardAbout.nameError')).toHaveText('Bitte gib deinen Namen ein.')
  await expect(page.getByTestId('wizardAbout.birthDateError')).toHaveText(
    'Bitte gib dein Geburtsdatum ein.',
  )
  await expect(page.getByTestId('wizardAbout.cityError')).toHaveText(
    'Bitte wähle deinen Ort aus der Liste.',
  )
  await step(page, 'about')

  // The database judges the age: 18 to 99 today.
  await fillAbout(page)
  await page.getByTestId('wizardAbout.birthDate').fill(`${new Date().getFullYear() - 10}-01-01`)
  await page.getByTestId('wizard.next').click()
  await expect(page.getByTestId('wizardAbout.birthDateError')).toHaveText(
    'Bitte gib ein Geburtsdatum an, mit dem du zwischen 18 und 99 Jahre alt bist.',
  )
  await page.getByTestId('wizardAbout.birthDate').fill('1990-06-15')
  await page.getByTestId('wizard.next').click()
  await step(page, 'photo')
  await page.getByTestId('wizard.tertiary').click()

  // No genre: the question says so (her weekends are not asked: they come from codes).
  // "Andere" without her word is the database's to refuse.
  await step(page, 'weekends-genre')
  await page.getByTestId('wizard.next').click()
  await expect(page.getByTestId('wizardWeekends.genreError')).toHaveText(
    'Bitte wähle mindestens ein Genre aus.',
  )
  await step(page, 'weekends-genre')
  await page.getByTestId('wizardWeekends.genre.andere').click()
  await expect(page.getByTestId('wizardWeekends.genreError')).toHaveCount(0)
  await page.getByTestId('wizard.next').click()
  await expect(page.getByTestId('wizardWeekends.otherError')).toHaveText(
    'Bitte schreib dazu, welches Genre du meinst.',
  )
  await step(page, 'weekends-genre')
  await page.getByTestId('wizardWeekends.genre.andere').click()
  await page.getByTestId('wizardWeekends.genre.lyrik').click()
  await page.getByTestId('wizard.next').click()

  // An empty top list.
  await step(page, 'top')
  await page.getByTestId('wizard.next').click()
  await expect(page.getByTestId('wizardTop.booksError')).toHaveText(
    'Trag mindestens ein Lieblingsbuch ein.',
  )
  await step(page, 'top')
  await page.getByTestId('wizardTop.title').first().fill('Middlemarch')
  await page.getByTestId('wizard.next').click()
  await step(page, 'hate')
})

test('a complete member edits a section and the minimums still hold', async ({ page }) => {
  const member = await signUpMember('Lena Sommer')
  await completeMember(member)
  await emailCooldown()
  await signInThroughScreens(page, member.email)

  await page.goto('/profil/bearbeiten')
  for (const section of ['photo', 'about', 'weekends-genre', 'top', 'hate', 'bio']) {
    await expect(page.getByTestId(`profileEdit.${section}`)).toBeVisible()
  }
  await expect(page.getByTestId('profileEdit.top')).toContainText('Middlemarch')

  // A complete profile's steps open in edit mode, not in the wizard.
  await page.goto('/profil/assistent/top')
  await expect(page).toHaveURL(/\/profil\/bearbeiten\/top$/)
  await page.goto('/profil/bearbeiten')

  // Top 3: emptied, it is queued like any save and she is back on the profile at once.
  // The database refuses later, with its own sentence, in a banner that leads back.
  await page.getByTestId('profileEdit.top').click()
  await expect(page).toHaveURL(/\/profil\/bearbeiten\/top$/)
  await expect(page.getByTestId('wizard.progress')).toHaveCount(0)
  await expect(page.getByTestId('wizard.next')).toHaveText('Speichern')
  await page.getByTestId('wizardTop.title').first().fill('')
  await page.getByTestId('wizard.next').click()
  await expect(page).toHaveURL(/\/profil$/)
  await expect(page.getByTestId('profile.refusalSentence')).toHaveText(
    'Mindestens ein Lieblingsbuch gehört zu deinem Profil.',
  )
  expect(await booksOf(member.email, 'top')).toEqual(['Middlemarch'])
  await page.getByTestId('profile.refusalGo').click()
  await expect(page).toHaveURL(/\/profil\/bearbeiten\/top$/)
  // What she had entered, with the sentence under it.
  await expect(page.getByTestId('wizardTop.title').first()).toHaveValue('')
  await expect(page.getByTestId('wizardTop.booksError')).toHaveText(
    'Mindestens ein Lieblingsbuch gehört zu deinem Profil.',
  )
  await page.getByTestId('wizardTop.title').first().fill('Daniel Deronda')
  await page.getByTestId('wizard.next').click()
  await expect(page).toHaveURL(/\/profil$/)
  await expect(page.getByTestId('profile.refusal')).toHaveCount(0)
  await expect.poll(() => booksOf(member.email, 'top')).toEqual(['Daniel Deronda'])

  // Genres: the last one cannot be let go, three can be chosen and a fourth only says the limit.
  await page.goto('/profil/bearbeiten/weekends-genre')
  const chosen = page.locator('[data-testid^="wizardWeekends.genre."][aria-pressed="true"]')
  await expect(chosen).toHaveCount(1)
  await page.getByTestId('wizardWeekends.genre.klassiker').click()
  await page.getByTestId('wizard.next').click()
  await expect(page.getByTestId('wizardWeekends.genreError')).toHaveText(
    'Bitte wähle mindestens ein Genre aus.',
  )
  for (const key of ['lyrik', 'romance', 'sachbuch', 'klassiker']) {
    await page.getByTestId(`wizardWeekends.genre.${key}`).click()
  }
  await expect(page.getByTestId('wizardWeekends.genreHint')).toHaveText('Höchstens drei Genres.')
  await expect(chosen).toHaveCount(3)
  await page.getByTestId('wizard.next').click()
  await expect(page).toHaveURL(/\/profil$/)
  await expect
    .poll(async () => (await profileOf(member.email)).genres)
    .toEqual(['lyrik', 'romance', 'sachbuch'])
  await page.goto('/profil/bearbeiten')
  await expect(page.getByTestId('profileEdit.weekends-genre')).toContainText('Lyrik, Romance, Sachbuch')

  // Weekends: hers, read-only, nothing to take away here.
  await page.goto('/profil/bearbeiten/weekends-genre')
  await expect(page.getByTestId('wizardWeekends.weekend')).toHaveCount(1)
  await expect(page.getByTestId('wizardWeekends.weekend').locator('button')).toHaveCount(0)

  // Name: neither can a required field be emptied.
  await page.goto('/profil/bearbeiten/about')
  await page.getByTestId('wizardAbout.name').fill('')
  await page.getByTestId('wizard.next').click()
  await expect(page).toHaveURL(/\/profil$/)
  await expect(page.getByTestId('profile.refusalSentence')).toHaveText(
    'Name, Geburtsdatum, Wohnort und Genres gehören zu deinem Profil und können nicht leer bleiben.',
  )
  // The profile shows what the database holds again.
  await expect(page.getByTestId('profile.name')).toBeVisible()
  expect((await profileOf(member.email)).name).toBe('Lena Sommer')

  // The back chevron leads to the list.
  await page.goto('/profil/bearbeiten/about')
  await page.getByTestId('wizard.back').click()
  await expect(page).toHaveURL(/\/profil\/bearbeiten$/)
})
