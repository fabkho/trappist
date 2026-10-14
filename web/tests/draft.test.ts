import { describe, expect, it } from 'vitest'
import { checkAbout, checkBio, checkBooks, checkGenres } from '@/data/checks'
import {
  confirmSection,
  draftKey,
  editSection,
  emptyDraft,
  formValues,
  mergedFacts,
  readDraft,
  rowsFrom,
  writeDraft,
} from '@/data/draft'
import { NO_HANDLES, NO_MORE } from '@/data/more'
import { resumeStep, type OwnProfile } from '@/data/profile'
import type { KeyValueStorage } from '@/data/saveQueue'

/**
 * The wizard's draft on the device (app/data/draft.ts) and the rules it checks
 * before anything is sent (app/data/checks.ts). Pure: no stack involved.
 */

function memoryStorage(): KeyValueStorage {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

/** Her profile as the database has it after step 1 was saved and passed. */
const stored: OwnProfile = {
  id: 'ida',
  name: 'Ida Testerin',
  birthDate: '1990-06-15',
  city: 'Freiburg im Breisgau',
  lat: 47.99,
  lng: 7.85,
  city2: null,
  lat2: null,
  lng2: null,
  genres: [],
  genreOther: null,
  bio: null,
  job: null,
  avatarPath: null,
  avatarUrl: null,
  topBooks: [],
  hateBooks: [],
  weekendIds: [],
  weekends: [],
  more: NO_MORE,
  handles: NO_HANDLES,
  wizardStep: 'about',
  completedAt: null,
  isComplete: false,
  isHost: false,
}

describe('the draft', () => {
  it('shows her draft over the stored profile, and the stored profile where she has none', () => {
    const draft = emptyDraft()
    expect(formValues('about', stored, draft)).toEqual({
      name: 'Ida Testerin',
      birthDate: '1990-06-15',
      job: '',
      city: { name: 'Freiburg im Breisgau', lat: 47.99, lng: 7.85 },
      city2: null,
    })
    editSection(draft, 'about', { name: 'Ida T.', birthDate: '1991-02-03', city: null })
    expect(formValues('about', stored, draft)).toEqual({ name: 'Ida T.', birthDate: '1991-02-03', city: null })
    expect(formValues('top', stored, draft)).toEqual([
      { title: '', author: '' },
      { title: '', author: '' },
      { title: '', author: '' },
    ])
  })

  it('resumes where the device says she is, before the database has heard of it', () => {
    const draft = emptyDraft()
    expect(resumeStep(mergedFacts(stored, draft))).toBe('photo')

    // Photo skipped, step 3 filled, both still on their way to the database.
    draft.passed = 'photo'
    editSection(draft, 'weekends-genre', {
      genres: ['klassiker', 'andere'],
      genreOther: ' Graphic Novels ',
    })
    draft.passed = 'weekends-genre'
    const facts = mergedFacts(stored, draft)
    expect(facts).toMatchObject({
      wizardStep: 'weekends-genre',
      genres: ['klassiker', 'andere'],
      genreOther: 'Graphic Novels',
    })
    expect(resumeStep(facts)).toBe('top')

    // The database is further than this device (another phone): its word counts.
    expect(mergedFacts({ ...stored, wizardStep: 'hate' }, draft).wizardStep).toBe('hate')

    // A required answer she emptied in the draft sends her back there.
    editSection(draft, 'about', { name: '', birthDate: '1990-06-15', city: null })
    expect(resumeStep(mergedFacts(stored, draft))).toBe('about')
  })

  it('lets a confirmed section go, unless she changed it since', () => {
    const draft = emptyDraft()
    const sent = editSection(draft, 'bio', 'Ich lese langsam.')
    const newer = editSection(draft, 'bio', 'Ich lese langsam und doppelt.')
    expect(newer).toBeGreaterThan(sent)

    expect(confirmSection(draft, 'bio', sent)).toBe(false)
    expect(draft.sections.bio?.values).toBe('Ich lese langsam und doppelt.')
    expect(confirmSection(draft, 'bio', newer)).toBe(true)
    expect(draft.sections.bio).toBeUndefined()

    // Revisions are never handed out twice, even after a section went.
    expect(editSection(draft, 'bio', 'Neu')).toBeGreaterThan(newer)
  })

  it('survives a reload, per member, and an unreadable one is an empty one', () => {
    const storage = memoryStorage()
    const draft = emptyDraft()
    editSection(draft, 'top', [
      { title: 'Middlemarch', author: 'George Eliot' },
      { title: '', author: '' },
      { title: '', author: '' },
    ])
    draft.passed = 'weekends-genre'
    writeDraft(storage, draftKey('ida'), draft)

    expect(readDraft(storage, draftKey('ida'))).toEqual(draft)
    expect(readDraft(storage, draftKey('lena'))).toEqual(emptyDraft())

    storage.setItem(draftKey('ida'), '{not json')
    expect(readDraft(storage, draftKey('ida'))).toEqual(emptyDraft())

    // An empty draft leaves nothing behind.
    writeDraft(storage, draftKey('ida'), emptyDraft())
    expect(storage.getItem(draftKey('ida'))).toBeNull()
  })
})

describe('the rules checked before sending', () => {
  const today = new Date('2026-06-01T12:00:00')

  it('says what the database would say about name and date of birth', () => {
    expect(checkAbout({ name: 'Ida', birthDate: '1990-06-15' }, today)).toEqual({})
    expect(checkAbout({ name: ' I ', birthDate: null }, today)).toEqual({
      name: 'Dein Name braucht 2 bis 40 Zeichen.',
    })
    expect(checkAbout({ name: 'x'.repeat(41), birthDate: '2016-01-01' }, today)).toEqual({
      name: 'Dein Name braucht 2 bis 40 Zeichen.',
      birthDate: 'Bitte gib ein Geburtsdatum an, mit dem du zwischen 18 und 99 Jahre alt bist.',
    })
    // 18 to 99 today: 18 today and 99 until tomorrow still count.
    expect(checkAbout({ name: 'Ida', birthDate: '2008-06-01' }, today)).toEqual({})
    expect(checkAbout({ name: 'Ida', birthDate: '2008-06-02' }, today).birthDate).toBeDefined()
    expect(checkAbout({ name: 'Ida', birthDate: '1926-06-02' }, today)).toEqual({})
    expect(checkAbout({ name: 'Ida', birthDate: '1926-06-01' }, today).birthDate).toBeDefined()
    // Beruf: optional, at most 60.
    expect(checkAbout({ name: 'Ida', birthDate: null, job: 'x'.repeat(60) }, today)).toEqual({})
    expect(checkAbout({ name: 'Ida', birthDate: null, job: ' ' }, today)).toEqual({})
    expect(checkAbout({ name: 'Ida', birthDate: null, job: 'x'.repeat(61) }, today)).toEqual({
      job: 'Dein Beruf darf höchstens 60 Zeichen lang sein.',
    })
    // Empty is the screen's to say (it depends on the mode).
    expect(checkAbout({ name: '', birthDate: null }, today)).toEqual({})
  })

  it('checks genres and her own word for Andere', () => {
    expect(checkGenres(['klassiker', 'lyrik'], null)).toEqual({})
    // No maximum: every genre of the list may be ticked.
    expect(checkGenres(['klassiker', 'lyrik', 'romance', 'sachbuch', 'fantasy-sf', 'krimi-thriller'], null)).toEqual({})
    expect(checkGenres([], null)).toEqual({})
    expect(checkGenres(['lyrik', 'lyrik'], null)).toEqual({
      genres: 'Jedes Genre kannst du nur einmal wählen.',
    })
    // Whether a key is offered is the database's to say (the Orga's lists change): no check here.
    expect(checkGenres(['comics'], null)).toEqual({})
    expect(checkGenres(['andere'], '  ')).toEqual({
      genreOther: 'Bitte schreib dazu, welches Genre du meinst.',
    })
    expect(checkGenres(['andere'], 'x'.repeat(41))).toEqual({
      genreOther: 'Dein Genre darf höchstens 40 Zeichen lang sein.',
    })
    expect(checkGenres(['lyrik'], '')).toEqual({})
  })

  it('gives a list as many rows as books, the Lieblingsbücher at least three', () => {
    const books = Array.from({ length: 10 }, (_, n) => ({ title: `Buch ${n + 1}`, author: null }))
    expect(rowsFrom([], 3)).toHaveLength(3)
    expect(rowsFrom([], 0)).toEqual([])
    expect(rowsFrom(books.slice(0, 4), 3).map((r) => r.title)).toEqual(['Buch 1', 'Buch 2', 'Buch 3', 'Buch 4'])
    expect(rowsFrom(books, 3)).toHaveLength(10)
    expect(rowsFrom([...books, { title: 'Elf', author: null }], 3)).toHaveLength(10)
  })

  it('checks books and the bio', () => {
    expect(checkBooks([{ title: 'Middlemarch', author: '' }, { title: '', author: 'x' }])).toEqual({})
    expect(checkBooks([{ title: 'x'.repeat(121) }])).toEqual({
      books: 'Jedes Buch braucht einen Titel mit höchstens 120 Zeichen.',
    })
    expect(checkBooks([{ title: 'Middlemarch', author: 'x'.repeat(81) }])).toEqual({
      books: 'Der Name der Autorin oder des Autors darf höchstens 80 Zeichen lang sein.',
    })
    expect(checkBooks(Array.from({ length: 10 }, () => ({ title: 'Buch' })))).toEqual({})
    expect(checkBooks(Array.from({ length: 11 }, () => ({ title: 'Buch' })))).toEqual({
      books: 'Höchstens zehn Bücher pro Liste.',
    })
    expect(checkBio('x'.repeat(300))).toEqual({})
    expect(checkBio('x'.repeat(301))).toEqual({ bio: 'Dein Text darf höchstens 300 Zeichen lang sein.' })
  })
})
