import { describe, expect, it } from 'vitest'
import { missingParts } from '@/components/shell/missing'
import { shell } from '@/copy/shell'
import { initialsAvatar, AVATAR_FILLS } from '@/data/initialsAvatar'
import {
  ageFrom,
  birthDateInRange,
  birthDateRange,
  birthdayIn,
  explainProfileError,
  isRetryable,
  parseMissing,
  resumeStep,
  stepIsFilled,
  translateProfileError,
  weekendsFilled,
  type OwnProfile,
} from '@/data/profile'

/**
 * The rules the screens lean on that need no database: where the wizard
 * resumes, how old a member is shown as, the fallback avatar, and the German
 * for each refusal the database can raise. The refusals themselves are
 * produced for real in profile.test.ts; here every key gets its sentence.
 */

type Facts = Parameters<typeof resumeStep>[0]

const blank: Facts = {
  name: null,
  birthDate: null,
  city: null,
  genres: [],
  genreOther: null,
  topBooks: [],
  weekendIds: [],
  wizardStep: null,
  completedAt: null,
}

const about = { name: 'Ida', birthDate: '1990-06-15', city: 'Leipzig' } satisfies Partial<OwnProfile>
const weekendsGenre = { weekendIds: ['w1'], genres: ['lyrik'] } satisfies Partial<OwnProfile>
const top = { topBooks: [{ title: 'Emma', author: null }] } satisfies Partial<OwnProfile>

describe('where the wizard resumes', () => {
  it('starts a new member at "about"', () => {
    expect(resumeStep(blank)).toBe('about')
  })

  it('keeps her at a required step until it is filled, even if she got past it', () => {
    expect(resumeStep({ ...blank, name: 'Ida', wizardStep: 'about' })).toBe('about')
  })

  it('asks for the photo once, and never again after she skipped it', () => {
    expect(resumeStep({ ...blank, ...about, wizardStep: 'about' })).toBe('photo')
    expect(resumeStep({ ...blank, ...about, wizardStep: 'photo' })).toBe('weekends-genre')
  })

  it('wants a weekend, a genre, and her own wording when the genre is "andere"', () => {
    const passed = { ...blank, ...about, wizardStep: 'weekends-genre' as const }
    expect(resumeStep({ ...passed, genres: ['lyrik'] })).toBe('weekends-genre')
    expect(resumeStep({ ...passed, weekendIds: ['w1'], genres: [] })).toBe('weekends-genre')
    expect(resumeStep({ ...passed, ...weekendsGenre, genres: ['andere'] })).toBe('weekends-genre')
    expect(resumeStep({ ...passed, ...weekendsGenre, genres: ['lyrik', 'andere'] })).toBe('weekends-genre')
    expect(resumeStep({ ...passed, ...weekendsGenre, genres: ['andere'], genreOther: 'Comics' })).toBe('top')
    expect(resumeStep({ ...passed, ...weekendsGenre, genres: ['lyrik', 'klassiker', 'romance'] })).toBe('top')
  })

  it('wants at least one favourite book', () => {
    const passed = { ...blank, ...about, ...weekendsGenre, wizardStep: 'top' as const }
    expect(resumeStep(passed)).toBe('top')
    expect(resumeStep({ ...passed, ...top })).toBe('hate')
  })

  it('lets the books she could not stand and the bio be skipped', () => {
    const filled = { ...blank, ...about, ...weekendsGenre, ...top }
    expect(resumeStep({ ...filled, wizardStep: 'hate' })).toBe('bio')
    // Everything passed and filled, but completing never went through: the
    // last step, whose "Weiter" completes.
    expect(resumeStep({ ...filled, wizardStep: 'bio' })).toBe('bio')
  })

  it('goes back to the first gap, not to the furthest step', () => {
    // Passed everything once, then her favourites were somehow emptied.
    expect(resumeStep({ ...blank, ...about, ...weekendsGenre, wizardStep: 'bio' })).toBe('top')
  })

  it('is done once the profile is complete, whatever else is recorded', () => {
    expect(resumeStep({ ...blank, completedAt: '2026-10-02T12:00:00Z' })).toBe('done')
  })
})

describe('the host and her weekends (she is at all of them)', () => {
  const genresOnly = { ...blank, ...about, genres: ['lyrik' as const], wizardStep: 'weekends-genre' as const }

  it('fills her weekends without a single one; a member needs at least one', () => {
    expect(weekendsFilled({ weekendIds: [], isHost: true })).toBe(true)
    expect(weekendsFilled({ weekendIds: [], isHost: false })).toBe(false)
    expect(weekendsFilled({ weekendIds: [] })).toBe(false)
    expect(weekendsFilled({ weekendIds: ['w1'] })).toBe(true)
  })

  it('lets the host past "Wochenenden und Genres" with genres only, and keeps a member there', () => {
    expect(stepIsFilled('weekends-genre', { ...genresOnly, isHost: true })).toBe(true)
    expect(resumeStep({ ...genresOnly, isHost: true })).toBe('top')
    expect(stepIsFilled('weekends-genre', { ...genresOnly, isHost: false })).toBe(false)
    expect(resumeStep({ ...genresOnly, isHost: false })).toBe('weekends-genre')
  })

  it('still wants a genre from the host', () => {
    expect(resumeStep({ ...genresOnly, genres: [], isHost: true })).toBe('weekends-genre')
  })

  it('does not name weekends among what the host still lacks on the locked screens', () => {
    const p = { ...blank, ...about, genres: ['lyrik'], topBooks: top.topBooks } as unknown as OwnProfile
    expect(missingParts({ ...p, isHost: true })).toEqual([shell.missing.nothing])
    expect(missingParts({ ...p, isHost: false })).toEqual([shell.missing.weekends])
  })
})

describe('age', () => {
  it('is exact (spec 9): completed years, turning on her birthday', () => {
    expect(ageFrom('1990-06-15', new Date('2026-06-14T12:00:00'))).toBe(35)
    expect(ageFrom('1990-06-15', new Date('2026-06-15T12:00:00'))).toBe(36)
    expect(ageFrom('1990-06-15', new Date('2026-12-31T12:00:00'))).toBe(36)
  })

  it('counts a 29 February birthday on the 28th in a common year, like the database', () => {
    expect(birthdayIn('2000-02-29', 2027)).toBe('2027-02-28')
    expect(birthdayIn('2000-02-29', 2028)).toBe('2028-02-29')
    expect(ageFrom('2000-02-29', new Date('2027-02-27T12:00:00'))).toBe(26)
    expect(ageFrom('2000-02-29', new Date('2027-02-28T12:00:00'))).toBe(27)
    expect(ageFrom('2000-02-29', new Date('2028-02-28T12:00:00'))).toBe(27)
    expect(ageFrom('2000-02-29', new Date('2028-02-29T12:00:00'))).toBe(28)
  })

  it('offers the dates the database accepts: 18 to 99 years old today', () => {
    const today = new Date('2026-06-01T12:00:00')
    expect(birthDateRange(today)).toEqual({ earliest: '1926-06-02', latest: '2008-06-01' })
    expect(birthDateInRange('2008-06-01', today)).toBe(true)
    expect(birthDateInRange('2008-06-02', today)).toBe(false)
    expect(birthDateInRange('1926-06-02', today)).toBe(true)
    expect(birthDateInRange('1926-06-01', today)).toBe(false)
    expect(birthDateInRange('1990-02-30', today)).toBe(false)
    expect(birthDateRange(new Date('2028-02-29T12:00:00'))).toEqual({ earliest: '1928-03-01', latest: '2010-02-28' })
  })
})

describe('the initials avatar', () => {
  const id = '7f3c2a10-5b1e-4c3d-9a8f-0e1d2c3b4a59'

  it('takes the first and last initial', () => {
    expect(initialsAvatar(id, 'Ida Testerin').initials).toBe('IT')
    expect(initialsAvatar(id, 'Anna-Lena Maria Müller').initials).toBe('AM')
    expect(initialsAvatar(id, 'ida').initials).toBe('I')
    expect(initialsAvatar(id, '  (Özlem)  ').initials).toBe('Ö')
    expect(initialsAvatar(id, null).initials).toBe('')
  })

  it('picks the same fill for the same member, always, whatever her name', () => {
    const fill = initialsAvatar(id, 'Ida').fill
    expect(initialsAvatar(id, 'Ida Umbenannt').fill).toBe(fill)
    expect(initialsAvatar(id.toUpperCase(), null).fill).toBe(fill)
    expect(AVATAR_FILLS).toContain(fill)
  })

  it('pins the algorithm a native port has to match (FNV-1a, mod 6)', () => {
    // Checked against an independent FNV-1a (Python) when written.
    expect(initialsAvatar('00000000-0000-0000-0000-000000000000', null).fill).toBe('avatar4')
    expect(initialsAvatar('de000000-0000-4000-8000-000000000001', null).fill).toBe('avatar6')
  })

  it('spreads members over all six fills', () => {
    const fills = new Set(
      Array.from({ length: 60 }, (_, i) =>
        initialsAvatar(`00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, null).fill,
      ),
    )
    expect(fills.size).toBe(6)
  })
})

describe('the German for every refusal', () => {
  const cases: Array<[string, string, string | null]> = [
    ['birth_date_out_of_range', 'Bitte gib ein Geburtsdatum an, mit dem du zwischen 18 und 99 Jahre alt bist.', 'birthDate'],
    ['account_banned', 'Dein Konto ist gesperrt. Wende dich bitte an die Organisatorin.', null],
    ['new row for relation "profiles" violates check constraint "profiles_name_len"', 'Dein Name braucht 2 bis 40 Zeichen.', 'name'],
    ['location_outside_germany', 'Bitte wähle einen Ort in Deutschland.', 'city'],
    ['violates check constraint "profiles_location_complete"', 'Bitte wähle deinen Ort aus der Liste.', 'city'],
    ['violates check constraint "profiles_genres_count"', 'Bitte wähle ein bis drei Genres aus.', 'genres'],
    ['violates check constraint "profiles_genres_known"', 'Bitte wähle Genres aus der Liste.', 'genres'],
    ['violates check constraint "profiles_genres_distinct"', 'Jedes Genre kannst du nur einmal wählen.', 'genres'],
    ['violates check constraint "profiles_genre_other_required"', 'Bitte schreib dazu, welches Genre du meinst.', 'genreOther'],
    ['violates check constraint "profiles_genre_other_len"', 'Dein Genre darf höchstens 40 Zeichen lang sein.', 'genreOther'],
    ['violates check constraint "profiles_bio_len"', 'Dein Text darf höchstens 300 Zeichen lang sein.', 'bio'],
    ['violates check constraint "books_title_len"', 'Jedes Buch braucht einen Titel mit höchstens 120 Zeichen.', 'books'],
    ['violates check constraint "books_author_len"', 'Der Name der Autorin oder des Autors darf höchstens 80 Zeichen lang sein.', 'books'],
    ['books_too_many', 'Höchstens drei Bücher pro Liste.', 'books'],
    ['top_books_required', 'Mindestens ein Lieblingsbuch gehört zu deinem Profil.', 'books'],
    ['weekends_required', 'Mindestens ein Wochenende gehört zu deinem Profil.', 'weekends'],
    ['weekend_unavailable', 'Eines dieser Wochenenden gibt es nicht mehr. Bitte wähl noch einmal aus.', 'weekends'],
    ['profile_field_required', 'Name, Geburtsdatum, Wohnort und Genres gehören zu deinem Profil und können nicht leer bleiben.', null],
    ['mime type image/png is not supported', 'Bitte wähle ein Foto im Format JPEG oder WebP.', 'avatar'],
    ['The object exceeded the maximum allowed size', 'Das Foto ist zu groß. Es darf höchstens 2 MB haben.', 'avatar'],
    ['not_signed_in', 'Bitte melde dich noch einmal an.', null],
    ['JWT expired', 'Bitte melde dich noch einmal an.', null],
    ['TypeError: Failed to fetch', 'Keine Verbindung. Bitte versuch es noch einmal, wenn du wieder online bist.', null],
    // Safari (and the installed app on iPhone) says it this way.
    ['TypeError: Load failed', 'Keine Verbindung. Bitte versuch es noch einmal, wenn du wieder online bist.', null],
    ['something nobody planned for', 'Da ist etwas schiefgegangen. Bitte versuch es noch einmal.', null],
  ]

  it.each(cases)('%s', (message, sentence, field) => {
    expect(explainProfileError(message)).toEqual({ sentence, field })
  })

  it('tells a write worth sending again from a refusal (the save queue)', () => {
    const saved = (message: string) => {
      const { sentence, field } = explainProfileError(message)
      return { error: sentence, field }
    }
    for (const transient of ['TypeError: Load failed', 'TypeError: Failed to fetch', 'JWT expired', 'not_signed_in', 'upstream connect error']) {
      expect(isRetryable(saved(transient)), transient).toBe(true)
    }
    for (const refusal of ['location_outside_germany', 'profiles_name_len', 'weekends_required', 'profile_field_required', 'mime type image/png']) {
      expect(isRetryable(saved(refusal)), refusal).toBe(false)
    }
    expect(isRetryable({ error: null, field: null })).toBe(false)
  })

  it('names what is missing when completion is refused', () => {
    const message = 'profile_incomplete: name, birth_date, city, genres, genre_other, weekends, top_books'
    expect(parseMissing(message)).toEqual([
      'name',
      'birth_date',
      'city',
      'genres',
      'genre_other',
      'weekends',
      'top_books',
    ])
    expect(translateProfileError(message)).toBe(
      'Für dein Profil fehlt noch: Name, Geburtsdatum, Wohnort, mindestens ein Lieblingsgenre, dein eigenes Genre, ' +
        'mindestens ein Wochenende und mindestens ein Lieblingsbuch.',
    )
    expect(translateProfileError('profile_incomplete: weekends')).toBe(
      'Für dein Profil fehlt noch: mindestens ein Wochenende.',
    )
  })
})
