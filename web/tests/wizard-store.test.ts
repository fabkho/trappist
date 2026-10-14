import { afterEach, describe, expect, it } from 'vitest'
import { createProfile } from '@/data/profile'
import { useProfileStore } from '@/stores/profile'
import { useWizardStore } from '@/stores/wizard'
import { completeMember, FIXTURE_BIRTH_DATE, FREIBURG, GREIFSWALD, signUpMember, type Member } from './support/member'
import { closeApp, launchApp, newDevice } from './support/nuxt'
import { sleep, sql } from './support/stack'

/**
 * Profil bearbeiten saves through the wizard's queue and shows the edit at once (stores/wizard.ts). What it
 * shows once the database has it is the database's answer, covers included: the owner's test round found the
 * covers of the books he had just added never appeared on his profile, because the profile was patched with
 * the list as sent (no covers) and never read again.
 */

const COVER = 'books/0123456789abcdef0123456789abcdef.jpg'

async function storesFor(member: Member) {
  launchApp(newDevice(), { backend: member.client })
  const profileStore = useProfileStore()
  expect(await profileStore.load()).toBe(true)
  const wizard = useWizardStore()
  expect(wizard.attach()).toBe(true)
  return { profileStore, wizard }
}

/** Until every queued write has gone through. */
async function drained(wizard: ReturnType<typeof useWizardStore>) {
  for (let i = 0; i < 100; i++) {
    if (wizard.queueState.jobs.length === 0 && wizard.queueState.status === 'idle') return
    await sleep(50)
  }
  throw new Error('the save queue did not drain')
}

describe('Profil bearbeiten and the covers', () => {
  afterEach(() => closeApp())

  it('shows the covers the database keeps once a book list is saved, not the list as sent', async () => {
    const ida = await signUpMember('Ida Umschlag')
    await completeMember(ida)
    // Our server kept a cover for her Middlemarch (as the books function does when she picks it).
    await sql("update public.books set cover = $2 where profile_id = $1 and title = 'Middlemarch'", [ida.id, COVER])
    const { profileStore, wizard } = await storesFor(ida)
    const kept = profileStore.profile!.topBooks[0]!.cover
    expect(kept).toMatch(new RegExp(`/covers/${COVER}$`))

    // She adds a book in Profil bearbeiten: shown at once, the cover she has stays on its book.
    wizard.submitEdit('top', [
      { title: 'Middlemarch', author: 'George Eliot' },
      { title: 'Stoner', author: 'John Williams' },
      { title: 'Die Wand', author: 'Marlen Haushofer' },
      { title: 'Emma', author: '' },
      { title: '', author: '' },
    ])
    expect(profileStore.profile!.topBooks).toEqual([
      { title: 'Middlemarch', author: 'George Eliot', cover: kept },
      { title: 'Stoner', author: 'John Williams' },
      { title: 'Die Wand', author: 'Marlen Haushofer' },
      { title: 'Emma', author: null },
    ])

    await drained(wizard)
    const stored = (await createProfile(ida.client).getOwnProfile()).data!
    expect(profileStore.profile!.topBooks).toEqual(stored.topBooks)
    expect(profileStore.profile!.topBooks[0]!.cover).toBe(kept)
  })

  it('shows the SuB-Leichen with the covers the database lends them', async () => {
    const nora = await signUpMember('Nora Stapel')
    await completeMember(nora)
    await sql("update public.books set cover = $2 where profile_id = $1 and title = 'Middlemarch'", [nora.id, COVER])
    const { profileStore, wizard } = await storesFor(nora)

    // The same book on her SuB: set_books() gives it the cover she already has for it.
    wizard.submitEdit('more', {
      screens: [],
      subBooks: [
        { title: 'Middlemarch', author: 'George Eliot' },
        { title: '', author: '' },
        { title: '', author: '' },
      ],
      readingLanguage: null,
      drinks: [],
      drinkOther: '',
      emojis: '',
      hobbies: [],
      hobbyOther: '',
      instagram: '',
      goodreads: '',
      reado: '',
      fable: '',
      bookie: '',
      tiktok: '',
    })
    await drained(wizard)
    expect(profileStore.profile!.more.subBooks).toEqual([
      { title: 'Middlemarch', author: 'George Eliot', cover: profileStore.profile!.topBooks[0]!.cover },
    ])
    expect(profileStore.profile!.more.subBooks[0]!.cover).toMatch(new RegExp(`/covers/${COVER}$`))
  })
})

describe('a book added on Mein Profil', () => {
  afterEach(() => closeApp())

  it('joins her Lieblingsbücher in the first free place at once, and is saved like an edit', async () => {
    const ida = await signUpMember('Ida Regal')
    await completeMember(ida)
    const { profileStore, wizard } = await storesFor(ida)

    expect(wizard.addBook('top', { title: '  Der   Zauberberg ', author: 'Thomas Mann' })).toEqual({ error: null, field: null })
    expect(profileStore.profile!.topBooks.map((b) => b.title)).toEqual(['Middlemarch', 'Stoner', 'Die Wand', 'Der Zauberberg'])
    await drained(wizard)
    const stored = (await createProfile(ida.client).getOwnProfile()).data!
    expect(stored.topBooks).toEqual([
      { title: 'Middlemarch', author: 'George Eliot', cover: null },
      { title: 'Stoner', author: 'John Williams', cover: null },
      { title: 'Die Wand', author: 'Marlen Haushofer', cover: null },
      { title: 'Der Zauberberg', author: 'Thomas Mann', cover: null },
    ])
    expect(profileStore.profile!.topBooks).toEqual(stored.topBooks)

    // Up to ten books, and a full list takes no eleventh.
    for (let n = 5; n <= 10; n++) {
      expect(wizard.addBook('top', { title: `Buch ${n}` })).toEqual({ error: null, field: null })
      await drained(wizard)
    }
    expect(profileStore.profile!.topBooks).toHaveLength(10)
    expect(wizard.addBook('top', { title: 'Emma' })).toEqual({ error: 'Höchstens zehn Bücher pro Liste.', field: 'books' })
  })

  it('joins her SuB-Leichen and leaves the rest of „Mehr über dich“ as it was', async () => {
    const nora = await signUpMember('Nora Regal')
    await completeMember(nora)
    const profile = createProfile(nora.client)
    await profile.saveMore({
      screens: [{ title: 'Fleabag' }, { title: 'Dark' }, { title: 'Arcane' }],
      subBooks: [{ title: 'Ulysses', author: 'James Joyce' }],
      readingLanguage: 'de',
      drinks: ['tee'],
      drinkOther: null,
      emojis: ['📚'],
      hobbies: ['yoga'],
      hobbyOther: null,
      instagram: 'nora.liest',
      goodreads: 'Nora R.',
      reado: 'nora_liest',
      fable: null,
      bookie: null,
      tiktok: 'nora.liest',
    })
    const { profileStore, wizard } = await storesFor(nora)

    wizard.addBook('sub', { title: 'Krieg und Frieden', author: 'Leo Tolstoi' })
    expect(profileStore.profile!.more.subBooks.map((b) => b.title)).toEqual(['Ulysses', 'Krieg und Frieden'])
    await drained(wizard)
    const stored = (await profile.getOwnProfile()).data!
    expect(stored.more).toMatchObject({
      screens: [{ title: 'Fleabag' }, { title: 'Dark' }, { title: 'Arcane' }],
      subBooks: [
        { title: 'Ulysses', author: 'James Joyce', cover: null },
        { title: 'Krieg und Frieden', author: 'Leo Tolstoi', cover: null },
      ],
      readingLanguage: 'de',
      drinks: ['tee'],
      emojis: ['📚'],
      hobbies: ['yoga'],
    })
    // The links the step has no field for yet stay as they were.
    expect(stored.handles).toEqual({
      instagram: 'nora.liest',
      goodreads: 'Nora R.',
      reado: 'nora_liest',
      fable: null,
      bookie: null,
      tiktok: 'nora.liest',
    })
  })
})

describe('the profile exists after Über dich', () => {
  afterEach(() => closeApp())

  it('completes when she leaves the first step, and the bonus steps after it end without completing again', async () => {
    const mia = await signUpMember('Mia Anfang')
    const { profileStore, wizard } = await storesFor(mia)
    expect(profileStore.isComplete).toBe(false)

    // „Über dich“ is all the database asks for: leaving it creates the profile, the next step is the photo's.
    wizard.submit('about', { name: 'Mia Anfang', birthDate: FIXTURE_BIRTH_DATE, job: '', city: FREIBURG })
    wizard.pass('about')
    expect(await wizard.finish('photo')).toEqual({ next: 'photo' })
    expect(profileStore.isComplete).toBe(true)
    expect(wizard.completion).toBeNull()

    // A bonus step of the complete profile is queued like any, and leaving the last one only empties the queue.
    wizard.submit('weekends-genre', { genres: ['lyrik', 'klassiker', 'romance', 'sachbuch', 'fantasy-sf'], genreOther: '' })
    wizard.pass('weekends-genre')
    wizard.skip('top')
    wizard.pass('more')
    expect(await wizard.finish('done')).toEqual({ next: 'done' })
    expect(profileStore.profile!.genres).toEqual(['lyrik', 'klassiker', 'romance', 'sachbuch', 'fantasy-sf'])
    expect(profileStore.profile!.wizardStep).toBe('more')
    expect(profileStore.profile!.topBooks).toEqual([])
  })

  it('takes her second place along, in the draft and in the stored profile', async () => {
    const liv = await signUpMember('Liv Zweiorte')
    const { profileStore, wizard } = await storesFor(liv)

    wizard.submit('about', { name: 'Liv Zweiorte', birthDate: FIXTURE_BIRTH_DATE, job: '', city: FREIBURG, city2: GREIFSWALD })
    // The draft keeps it (a killed app loses nothing), and the write carries it.
    expect(wizard.formValues('about', 'wizard').city2).toEqual(GREIFSWALD)
    wizard.pass('about')
    expect(await wizard.finish('photo')).toEqual({ next: 'photo' })

    const stored = profileStore.profile!
    expect(stored.city2).toBe('Greifswald')
    // Her second pin, jittered like the first one: never the centre the search returned.
    expect(stored.lat2).not.toBe(GREIFSWALD.lat)
    expect(Math.abs(stored.lat2! - GREIFSWALD.lat)).toBeLessThan(0.05)
    expect(Math.abs(stored.lng2! - GREIFSWALD.lng)).toBeLessThan(0.05)
    expect(Math.abs(stored.lat! - FREIBURG.lat)).toBeLessThan(0.05)
  })

  it('refuses to create the profile without a birthday, and names it', async () => {
    const nia = await signUpMember('Nia Lücke')
    const { profileStore, wizard } = await storesFor(nia)
    wizard.pass('about')
    const result = await wizard.finish('photo')
    expect(result).toEqual({ error: expect.stringContaining('Geburtsdatum') })
    expect(profileStore.isComplete).toBe(false)
    expect(wizard.completion?.missing).toEqual(expect.arrayContaining(['birth_date', 'city']))
  })
})
