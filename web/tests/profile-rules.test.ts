import { describe, expect, it } from 'vitest'
import { missingParts, profileGaps } from '@/components/shell/missing'
import { WIZARD_FORM_STEPS, WIZARD_OPTIONAL_STEPS } from '@/composables/useWizardStep'
import { shell } from '@/copy/shell'
import { initialsAvatar } from '@/data/initialsAvatar'
import {
  ageFrom,
  berlinDay,
  birthDateInRange,
  birthDateRange,
  birthdayIn,
  BOOKS_MAX,
  explainProfileError,
  isRetryable,
  parseMissing,
  resumeStep,
  stepIsFilled,
  TOP_BOOKS_MIN,
  translateProfileError,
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
  wizardStep: null,
  completedAt: null,
}

const about = { name: 'Ida', birthDate: '1990-06-15', city: 'Leipzig' } satisfies Partial<OwnProfile>
const weekendsGenre = { genres: ['lyrik'] } satisfies Partial<OwnProfile>
const top = {
  topBooks: [
    { title: 'Emma', author: null },
    { title: 'Persuasion', author: null },
    { title: 'Mansfield Park', author: null },
  ],
} satisfies Partial<OwnProfile>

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

  it('never asks for a genre or a weekend (a bonus, and they come from codes)', () => {
    const passed = { ...blank, ...about, wizardStep: 'weekends-genre' as const }
    expect(resumeStep({ ...passed, genres: [] })).toBe('top')
    expect(resumeStep({ ...passed, ...weekendsGenre, genres: ['andere'] })).toBe('top')
    expect(resumeStep({ ...passed, ...weekendsGenre, genres: ['lyrik', 'klassiker', 'romance'] })).toBe('top')
  })

  it('treats the favourites as a bonus: the step passes with none', () => {
    const passed = { ...blank, ...about, ...weekendsGenre, wizardStep: 'top' as const }
    expect(resumeStep(passed)).toBe('hate')
    expect(resumeStep({ ...passed, ...top })).toBe('hate')
  })

  it('lets the books she could not stand, the bio and "Mehr über dich" be skipped', () => {
    const filled = { ...blank, ...about, ...weekendsGenre, ...top }
    expect(resumeStep({ ...filled, wizardStep: 'hate' })).toBe('bio')
    expect(resumeStep({ ...filled, wizardStep: 'bio' })).toBe('more')
    // Everything passed and filled, but completing never went through: the
    // last step, whose "Weiter" completes.
    expect(resumeStep({ ...filled, wizardStep: 'more' })).toBe('more')
  })

  it('goes back to the first gap, not to the furthest step', () => {
    // Passed everything once, then her name was somehow emptied.
    expect(resumeStep({ ...blank, ...weekendsGenre, wizardStep: 'bio' })).toBe('about')
  })

  it('is done once the profile is complete, whatever else is recorded', () => {
    expect(resumeStep({ ...blank, completedAt: '2026-10-02T12:00:00Z' })).toBe('done')
  })
})

describe('weekends are not hers to fill', () => {
  const genresOnly = { ...blank, ...about, genres: ['lyrik' as const], wizardStep: 'weekends-genre' as const }

  it('lets a member and the host past "Genres und Wochenenden" with genres only', () => {
    expect(stepIsFilled('weekends-genre', genresOnly)).toBe(true)
    expect(resumeStep(genresOnly)).toBe('top')
  })

  it('does not ask for a genre', () => {
    expect(resumeStep({ ...genresOnly, genres: [] })).toBe('top')
  })

  it('never names weekends among what is still missing on the locked screens', () => {
    const p = { ...blank, ...about, genres: ['lyrik'], topBooks: top.topBooks, weekendIds: [] } as unknown as OwnProfile
    expect(missingParts({ ...p, isHost: true })).toEqual([shell.missing.nothing])
    expect(missingParts({ ...p, isHost: false })).toEqual([shell.missing.nothing])
  })
})

describe('what a complete profile still lacks (Profil vervollständigen)', () => {
  const whole = {
    ...blank,
    ...about,
    genres: ['lyrik'],
    ...top,
    bio: 'Ich lese langsam.',
    avatarUrl: 'https://example.test/a.jpg',
  } as unknown as OwnProfile

  it('names photo, genres, Lieblingsbücher and Über mich, in the order of the wizard', () => {
    const none = { ...whole, avatarUrl: null, genres: [], topBooks: [], bio: null } as OwnProfile
    expect(profileGaps(none).map((gap) => [gap.key, gap.step])).toEqual([
      ['photo', 'photo'],
      ['genres', 'weekends-genre'],
      ['top', 'top'],
      ['bio', 'bio'],
    ])
    expect(profileGaps({ ...whole, avatarUrl: null, topBooks: [] })).toMatchObject([{ key: 'photo' }, { key: 'top' }])
  })

  it('is empty once all four are there, and a blank bio counts as none', () => {
    expect(profileGaps(whole)).toEqual([])
    expect(profileGaps({ ...whole, bio: '   ' })).toMatchObject([{ key: 'bio', step: 'bio' }])
    expect(profileGaps(null)).toEqual([])
  })

  it('says it in one calm sentence, singular and plural', () => {
    expect(shell.profile.complete.missing(['Foto'])).toBe('Foto fehlt noch.')
    expect(shell.profile.complete.missing(['Foto', 'Lieblingsbücher'])).toBe('Foto und Lieblingsbücher fehlen noch.')
  })

  it('never asks for what the database requires: only Über dich is no bonus', () => {
    expect([...WIZARD_FORM_STEPS].filter((step) => !WIZARD_OPTIONAL_STEPS.has(step))).toEqual(['about'])
  })
})

describe('age', () => {
  // Instants, not local times: the day is the German one (Europe/Berlin), whatever zone the runner is in.
  it('is exact (spec 9): completed years, turning on her birthday', () => {
    expect(ageFrom('1990-06-15', new Date('2026-06-14T12:00:00Z'))).toBe(35)
    expect(ageFrom('1990-06-15', new Date('2026-06-15T12:00:00Z'))).toBe(36)
    expect(ageFrom('1990-06-15', new Date('2026-12-31T12:00:00Z'))).toBe(36)
  })

  it('counts a 29 February birthday on the 28th in a common year, like the database', () => {
    expect(birthdayIn('2000-02-29', 2027)).toBe('2027-02-28')
    expect(birthdayIn('2000-02-29', 2028)).toBe('2028-02-29')
    expect(ageFrom('2000-02-29', new Date('2027-02-27T12:00:00Z'))).toBe(26)
    expect(ageFrom('2000-02-29', new Date('2027-02-28T12:00:00Z'))).toBe(27)
    expect(ageFrom('2000-02-29', new Date('2028-02-28T12:00:00Z'))).toBe(27)
    expect(ageFrom('2000-02-29', new Date('2028-02-29T12:00:00Z'))).toBe(28)
  })

  it('offers the dates the database accepts: 18 to 99 years old today', () => {
    const today = new Date('2026-06-01T12:00:00Z')
    expect(birthDateRange(today)).toEqual({ earliest: '1926-06-02', latest: '2008-06-01' })
    expect(birthDateInRange('2008-06-01', today)).toBe(true)
    expect(birthDateInRange('2008-06-02', today)).toBe(false)
    expect(birthDateInRange('1926-06-02', today)).toBe(true)
    expect(birthDateInRange('1926-06-01', today)).toBe(false)
    expect(birthDateInRange('1990-02-30', today)).toBe(false)
    expect(birthDateRange(new Date('2028-02-29T12:00:00Z'))).toEqual({ earliest: '1928-03-01', latest: '2010-02-28' })
  })
})

describe('the German day', () => {
  it('is the calendar day in Europe/Berlin, CEST and CET alike', () => {
    expect(berlinDay(new Date('2026-06-14T21:59:59Z'))).toBe('2026-06-14') // 23:59:59 CEST
    expect(berlinDay(new Date('2026-06-14T22:00:00Z'))).toBe('2026-06-15') // 00:00 CEST
    expect(berlinDay(new Date('2027-01-14T22:59:59Z'))).toBe('2027-01-14') // 23:59:59 CET
    expect(berlinDay(new Date('2027-01-14T23:00:00Z'))).toBe('2027-01-15') // 00:00 CET
  })

  it('turns her age over at midnight in Germany, not on the device', () => {
    // Born 15 June: 23:59:59 on the 14th in Berlin, the birthday has not begun.
    expect(ageFrom('1990-06-15', new Date('2026-06-14T21:59:59Z'))).toBe(35)
    // 00:00 on the 15th in Berlin: she is 36 from here on.
    expect(ageFrom('1990-06-15', new Date('2026-06-14T22:00:00Z'))).toBe(36)
    // Los Angeles still says the 14th at this instant (19:00); the sheet and her profile say 36.
    expect(ageFrom('1990-06-15', new Date('2026-06-15T02:00:00Z'))).toBe(36)
  })

  it('moves the range she may enter at the German midnight', () => {
    expect(birthDateRange(new Date('2026-06-01T21:59:59Z')).latest).toBe('2008-06-01')
    expect(birthDateRange(new Date('2026-06-01T22:00:00Z')).latest).toBe('2008-06-02')
  })
})

describe('the initials avatar', () => {
  it('takes the first and last initial', () => {
    expect(initialsAvatar('Ida Testerin').initials).toBe('IT')
    expect(initialsAvatar('Anna-Lena Maria Müller').initials).toBe('AM')
    expect(initialsAvatar('ida').initials).toBe('I')
    expect(initialsAvatar('  (Özlem)  ').initials).toBe('Ö')
    expect(initialsAvatar(null).initials).toBe('')
  })
})

describe('the German for every refusal', () => {
  const cases: Array<[string, string, string | null]> = [
    ['birth_date_out_of_range', 'Bitte gib ein Geburtsdatum an, mit dem du zwischen 18 und 99 Jahre alt bist.', 'birthDate'],
    ['account_banned', 'Dein Konto ist gesperrt. Wende dich bitte an die Organisatorin.', null],
    ['new row for relation "profiles" violates check constraint "profiles_name_len"', 'Dein Name braucht 2 bis 40 Zeichen.', 'name'],
    ['location_outside_germany', 'Bitte wähle einen Ort in Deutschland.', 'city'],
    ['violates check constraint "profiles_location_complete"', 'Bitte wähle deinen Ort aus der Liste.', 'city'],
    ['violates check constraint "profiles_location2_complete"', 'Bitte wähle deinen zweiten Ort aus der Liste.', 'city2'],
    ['violates check constraint "profiles_city2_len"', 'Bitte wähle deinen zweiten Ort aus der Liste.', 'city2'],
    ['violates check constraint "profiles_genres_count"', 'Bitte wähle Genres aus der Liste.', 'genres'],
    ['violates check constraint "profiles_genres_known"', 'Bitte wähle Genres aus der Liste.', 'genres'],
    ['violates check constraint "profiles_genres_distinct"', 'Jedes Genre kannst du nur einmal wählen.', 'genres'],
    ['violates check constraint "profiles_genre_other_required"', 'Bitte schreib dazu, welches Genre du meinst.', 'genreOther'],
    ['violates check constraint "profiles_genre_other_len"', 'Dein Genre darf höchstens 40 Zeichen lang sein.', 'genreOther'],
    ['violates check constraint "profiles_bio_len"', 'Dein Text darf höchstens 300 Zeichen lang sein.', 'bio'],
    ['violates check constraint "books_title_len"', 'Jedes Buch braucht einen Titel mit höchstens 120 Zeichen.', 'books'],
    ['violates check constraint "books_author_len"', 'Der Name der Autorin oder des Autors darf höchstens 80 Zeichen lang sein.', 'books'],
    ['books_too_many', 'Höchstens zehn Bücher pro Liste.', 'books'],
    ['top_books_required', 'Mindestens drei Lieblingsbücher gehören zu deinem Profil.', 'books'],
    ['invite_code_required', 'Bitte gib einen Einladungscode ein.', 'invite'],
    ['invite_code_invalid', 'Diesen Einladungscode kennen wir nicht.', 'invite'],
    ['invite_code_no_weekend', 'Dieser Code gehört zu keinem Wochenende. Frag die Orga nach dem Code deines Wochenendes.', 'invite'],
    ['invite_weekend_already_yours', 'Dieses Wochenende gehört schon zu deinem Profil.', 'invite'],
    ['invite_code_expired', 'Dieser Einladungscode ist abgelaufen.', 'invite'],
    ['invite_code_exhausted', 'Dieser Einladungscode ist schon aufgebraucht.', 'invite'],
    ['invite_code_revoked', 'Dieser Einladungscode gilt nicht mehr.', 'invite'],
    ['profile_field_required', 'Name, Geburtsdatum und Wohnort gehören zu deinem Profil und können nicht leer bleiben.', null],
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
    for (const refusal of ['location_outside_germany', 'profiles_name_len', 'invite_code_expired', 'profile_field_required', 'mime type image/png']) {
      expect(isRetryable(saved(refusal)), refusal).toBe(false)
    }
    expect(isRetryable({ error: null, field: null })).toBe(false)
  })

  it('names what is missing when completion is refused', () => {
    const message = 'profile_incomplete: name, birth_date, city, genres, genre_other, top_books'
    expect(parseMissing(message)).toEqual(['name', 'birth_date', 'city', 'genres', 'genre_other', 'top_books'])
    expect(translateProfileError(message)).toBe(
      'Für dein Profil fehlt noch: Name, Geburtsdatum, Wohnort, mindestens ein Lieblingsgenre, dein eigenes Genre ' +
        'und mindestens drei Lieblingsbücher.',
    )
    expect(translateProfileError('profile_incomplete: top_books')).toBe(
      'Für dein Profil fehlt noch: mindestens drei Lieblingsbücher.',
    )
  })
})

describe('the Lieblingsbücher: three places, up to ten books', () => {
  const book = (n: number) => ({ title: `Buch ${n}`, author: null })

  it('offers three places and asks for none of them', () => {
    const base = { ...blank, ...about, ...weekendsGenre }
    expect(stepIsFilled('top', { ...base, topBooks: [] })).toBe(true)
    expect(stepIsFilled('top', { ...base, topBooks: [book(1), book(2)] })).toBe(true)
    expect(resumeStep({ ...base, wizardStep: 'weekends-genre', topBooks: [book(1)] })).toBe('top')
    expect(resumeStep({ ...base, wizardStep: 'top', topBooks: [book(1)] })).toBe('hate')
  })

  it('does not ask a complete profile again', () => {
    expect(resumeStep({ ...blank, topBooks: [book(1)], completedAt: '2026-10-02T12:00:00Z' })).toBe('done')
  })

  it('knows the bounds and the places it offers', () => {
    expect(TOP_BOOKS_MIN).toBe(3)
    expect(BOOKS_MAX).toBe(10)
  })
})
