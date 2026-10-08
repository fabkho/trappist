import { afterEach, describe, expect, it } from 'vitest'
import { createProfile } from '@/data/profile'
import { useProfileStore } from '@/stores/profile'
import { useWizardStore } from '@/stores/wizard'
import { completeMember, signUpMember, type Member } from './support/member'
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
      { title: 'Die Wand', author: '' },
      { title: '', author: '' },
    ])
    expect(profileStore.profile!.topBooks).toEqual([
      { title: 'Middlemarch', author: 'George Eliot', cover: kept },
      { title: 'Die Wand', author: null },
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
      screens: ['', '', ''],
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
    })
    await drained(wizard)
    expect(profileStore.profile!.more.subBooks).toEqual([
      { title: 'Middlemarch', author: 'George Eliot', cover: profileStore.profile!.topBooks[0]!.cover },
    ])
    expect(profileStore.profile!.more.subBooks[0]!.cover).toMatch(new RegExp(`/covers/${COVER}$`))
  })
})
