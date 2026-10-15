import { randomUUID } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import { createProfile, resumeStep, stepIsFilled, type Genre, type Profile } from '@/data/profile'
import { completeMember, FREIBURG, GREIFSWALD, signUpMember, type Member } from './support/member'
import { tinyJpeg, JPEG_MAGIC } from './support/photo'
import { createInviteCode, createWeekend, inviteCodeUses, sql, withHost } from './support/stack'
import { NO_HANDLES, NO_MORE } from '@/data/more'

/** Great-circle distance in km: how far the pin moved, as a map would show it. */
function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}

const thisYear = new Date().getFullYear()
/** A date of birth that makes her 34 today: 1 January has always passed. */
/** The three Lieblingsbücher a profile needs. */
const EMMA3 = [{ title: 'Emma', author: null }, { title: 'Persuasion', author: null }, { title: 'Mansfield Park', author: null }]
/**
 * The Serien & Filme of the „Mehr über dich" fixture, tagged per run as `matching.test.ts` tags its books: a
 * series picked from TMDB (kind, id, year), a film and a title typed as it is. A tag per run is a title nobody else
 * has (matching reads titles across the stack).
 */
const run = randomUUID().slice(0, 8)
const SERIES = { title: `Testserie Eins ${run}`, kind: 'tv', tmdbId: 67070, year: 2016 } as const
const FILM = { title: `Testfilm Zwei ${run}`, kind: 'movie', tmdbId: 438631, year: 2021 } as const
const TYPED = { title: `Testtitel Drei ${run}` }
/** …as the profile reads them back, a poster none. */
const readBack = (s: { title: string; kind?: string; tmdbId?: number; year?: number }) => ({
  title: s.title, kind: s.kind ?? null, tmdbId: s.tmdbId ?? null, year: s.year ?? null, cover: null,
})
/** The book of the „Mehr über dich“ fixture as the profile reads it back: no cover, no ISBN, no Klappentext. */
const RECOMMENDED = {
  title: 'Die Mitternachtsbibliothek',
  author: 'Matt Haig',
  cover: null,
  isbn: null,
  blurb: null,
  note: 'Hat mich getröstet.',
}
const born34 = `${thisYear - 34}-01-01`

async function own(profile: Profile) {
  const { data, error } = await profile.getOwnProfile()
  if (!data) throw new Error(`Could not read the own profile: ${error}`)
  return data
}

/**
 * The wizard, one step after the other, the way its screens will call the data
 * layer: every setter round-trips through the real database, and every refusal
 * comes back as the German sentence the screen shows, on the field it belongs to.
 */
describe('the profile wizard', () => {
  let ida: Member
  let profile: Profile
  let spring: string
  let summer: string
  let retired: string

  beforeAll(async () => {
    ida = await signUpMember('Ida Testerin')
    profile = createProfile(ida.client)
    spring = await createWeekend()
    summer = await createWeekend()
    retired = await createWeekend({ active: false })
  })

  it('starts a new member at the first step, with nothing but her name', async () => {
    const p = await own(profile)
    expect(p).toMatchObject({
      id: ida.id,
      name: 'Ida Testerin',
      birthDate: null,
      city: null,
      genres: [],
      topBooks: [],
      hateBooks: [],
      weekendIds: [],
      weekends: [],
      avatarUrl: null,
      wizardStep: null,
      isComplete: false,
      isHost: false,
    })
    expect(resumeStep(p)).toBe('about')
  })

  it('saves who she is, with the pin moved off the centre she picked', async () => {
    const saved = await profile.saveAboutYou({ name: 'Ida', birthDate: born34, city: FREIBURG })
    expect(saved).toEqual({ error: null, field: null })

    const p = await own(profile)
    expect(p).toMatchObject({ name: 'Ida', birthDate: born34, city: 'Freiburg im Breisgau' })
    expect([p.lat, p.lng]).not.toEqual([FREIBURG.lat, FREIBURG.lng])
    expect(km(FREIBURG, { lat: p.lat!, lng: p.lng! })).toBeLessThanOrEqual(2.5)
  })

  it('saves her second place with its own jittered pin, and clears it when none is sent', async () => {
    await profile.saveAboutYou({ name: 'Ida', birthDate: born34, city: FREIBURG })
    const before = await own(profile)
    // The stored place goes back unchanged, so the first pin stays where the database put it.
    const place = { name: before.city!, lat: before.lat!, lng: before.lng! }

    expect(await profile.saveAboutYou({ name: 'Ida', birthDate: born34, city: place, city2: GREIFSWALD })).toEqual({
      error: null,
      field: null,
    })
    const two = await own(profile)
    expect(two.city2).toBe('Greifswald')
    expect([two.lat2, two.lng2]).not.toEqual([GREIFSWALD.lat, GREIFSWALD.lng])
    expect(km(GREIFSWALD, { lat: two.lat2!, lng: two.lng2! })).toBeLessThanOrEqual(2.5)
    expect([two.lat, two.lng]).toEqual([before.lat, before.lng])

    // A write without the field (one from before the second place) leaves it alone; null clears it.
    await profile.saveAboutYou({ name: 'Ida', birthDate: born34, city: place })
    expect((await own(profile)).city2).toBe('Greifswald')
    expect(await profile.saveAboutYou({ name: 'Ida', birthDate: born34, city: place, city2: null })).toEqual({
      error: null,
      field: null,
    })
    const none = await own(profile)
    expect([none.city2, none.lat2, none.lng2]).toEqual([null, null, null])
  })

  it('drops a second place that is her Wohnort, and refuses one abroad on the field it belongs to', async () => {
    await profile.saveAboutYou({ name: 'Ida', birthDate: born34, city: FREIBURG })
    const stored = await own(profile)
    const place = { name: stored.city!, lat: stored.lat!, lng: stored.lng! }

    // Two equal places are one place: the database drops the second one (the form refuses it first).
    await profile.saveAboutYou({ name: 'Ida', birthDate: born34, city: place, city2: { ...place, name: ' Freiburg im Breisgau ' } })
    expect((await own(profile)).city2).toBeNull()

    expect(
      await profile.saveAboutYou({
        name: 'Ida',
        birthDate: born34,
        city: place,
        city2: { name: 'Wien', lat: 48.2082, lng: 16.3738 },
      }),
    ).toEqual({ error: 'Bitte wähle einen Ort in Deutschland.', field: 'city' })
  })
  it('saves her Beruf with the rest of step 1, or on its own, and leaves it alone when it is not sent', async () => {
    expect(await profile.saveAboutYou({ name: 'Ida', birthDate: born34, city: FREIBURG, job: '  Buchhändlerin ' })).toEqual({
      error: null,
      field: null,
    })
    expect((await own(profile)).job).toBe('Buchhändlerin')
    await profile.saveAboutYou({ name: 'Ida', birthDate: born34, city: FREIBURG })
    expect((await own(profile)).job).toBe('Buchhändlerin')
    expect(await profile.setJob('Lektorin')).toEqual({ error: null, field: null })
    expect((await own(profile)).job).toBe('Lektorin')
    expect(await profile.setJob('x'.repeat(61))).toEqual({
      error: 'Dein Beruf darf höchstens 60 Zeichen lang sein.',
      field: 'job',
    })
    expect(await profile.setJob('  ')).toEqual({ error: null, field: null })
    expect((await own(profile)).job).toBeNull()
  })

  it('keeps the pin where it is when the stored place is saved back unchanged', async () => {
    const before = await own(profile)
    await profile.saveAboutYou({
      name: 'Ida',
      birthDate: before.birthDate!,
      city: { name: before.city!, lat: before.lat!, lng: before.lng! },
    })
    const after = await own(profile)
    expect([after.lat, after.lng]).toEqual([before.lat, before.lng])
  })

  it('refuses an age outside 18–99 and a place abroad, on the field they belong to', async () => {
    expect(
      await profile.saveAboutYou({ name: 'Ida', birthDate: `${thisYear - 17}-01-01`, city: FREIBURG }),
    ).toEqual({
      error: 'Bitte gib ein Geburtsdatum an, mit dem du zwischen 18 und 99 Jahre alt bist.',
      field: 'birthDate',
    })
    expect(
      await profile.saveAboutYou({
        name: 'Ida',
        birthDate: born34,
        city: { name: 'Wien', lat: 48.2082, lng: 16.3738 },
      }),
    ).toEqual({ error: 'Bitte wähle einen Ort in Deutschland.', field: 'city' })
    expect(await profile.setName('I')).toEqual({
      error: 'Dein Name braucht 2 bis 40 Zeichen.',
      field: 'name',
    })
    expect((await own(profile)).name).toBe('Ida')
  })

  it('remembers a skipped photo and resumes after it', async () => {
    await profile.passStep('about')
    await profile.passStep('photo')
    expect(resumeStep(await own(profile))).toBe('weekends-genre')
  })

  it('offers the active weekends and not the retired ones', async () => {
    const { data } = await profile.listActiveWeekends()
    const ids = data!.map((w) => w.id)
    expect(ids).toContain(spring)
    expect(ids).not.toContain(retired)
    expect(data!.find((w) => w.id === spring)).toMatchObject({
      startsOn: '2026-05-01',
      endsOn: '2026-05-03',
      location: expect.stringContaining('Eifel'),
    })
  })

  it('has no way to set her own weekends: they come from codes', async () => {
    expect('setWeekends' in profile).toBe(false)
    const { error } = await ida.client.from('profile_weekends').insert({ profile_id: ida.id, weekend_id: spring })
    expect(error?.code).toBe('42501')
    expect((await own(profile)).weekendIds).toEqual([])
  })

  it('redeems a weekend\'s invite code: the weekend is hers, for one use of the code', async () => {
    const code = await createInviteCode({ maxUses: 5, weekendId: summer })
    const redeemed = await profile.redeemInvite(`  ${code.toLowerCase()} `)
    expect(redeemed.error).toBeNull()
    expect(redeemed.data).toMatchObject({ id: summer, startsOn: '2026-05-01', location: expect.stringContaining('Eifel') })
    const p = await own(profile)
    expect(p.weekendIds).toEqual([summer])
    expect(p.weekends.map((w) => w.id)).toEqual([summer])
    expect(await inviteCodeUses(code)).toBe(1)
  })

  it('refuses every code that cannot give her a weekend, in German, and changes nothing', async () => {
    const used = await createInviteCode({ maxUses: 1, uses: 1, weekendId: spring })
    const expired = await createInviteCode({ maxUses: 5, expiresAt: new Date(Date.now() - 86_400_000), weekendId: spring })
    const orga = await createInviteCode({ maxUses: 5 })
    const again = await createInviteCode({ maxUses: 5, weekendId: summer })
    const revoked = await createInviteCode({ maxUses: 5, weekendId: spring })
    await sql('update public.invite_codes set revoked_at = now() where code = $1', [revoked])

    const cases: Array<[string, string]> = [
      ['NIEGEHOERT', 'Diesen Einladungscode kennen wir nicht.'],
      ['   ', 'Bitte gib einen Einladungscode ein.'],
      [used, 'Dieser Einladungscode ist schon aufgebraucht.'],
      [expired, 'Dieser Einladungscode ist abgelaufen.'],
      [revoked, 'Dieser Einladungscode gilt nicht mehr.'],
      [orga, 'Dieser Code gehört zu keinem Wochenende. Frag die Orga nach dem Code deines Wochenendes.'],
      [again, 'Dieses Wochenende gehört schon zu deinem Profil.'],
    ]
    for (const [code, sentence] of cases) {
      expect(await profile.redeemInvite(code), code).toEqual({ data: null, error: sentence })
    }
    expect((await own(profile)).weekendIds).toEqual([summer])
    expect(await inviteCodeUses(again)).toBe(0)
  })

  it('reads a retired weekend she has as an id, not as a weekend she sees', async () => {
    await sql('insert into public.profile_weekends (profile_id, weekend_id) values ($1, $2)', [ida.id, retired])
    const p = await own(profile)
    expect(p.weekendIds.sort()).toEqual([summer, retired].sort())
    expect(p.weekends.map((w) => w.id)).toEqual([summer])
    await sql('delete from public.profile_weekends where profile_id = $1 and weekend_id = $2', [ida.id, retired])
  })

  it('stores any number of genres, and her own wording only with "andere"', async () => {
    expect(await profile.setGenres(['lyrik'])).toEqual({ error: null, field: null })
    expect(await own(profile)).toMatchObject({ genres: ['lyrik'], genreOther: null })

    expect(await profile.setGenres(['andere'])).toEqual({
      error: 'Bitte schreib dazu, welches Genre du meinst.',
      field: 'genreOther',
    })
    expect(await profile.setGenres(['klassiker', 'andere', 'romance'], 'Graphic Novels')).toEqual({
      error: null,
      field: null,
    })
    // Order is kept: it is the order she picked them in.
    expect(await own(profile)).toMatchObject({
      genres: ['klassiker', 'andere', 'romance'],
      genreOther: 'Graphic Novels',
    })

    await profile.setGenres(['krimi-thriller', 'sachbuch'], 'wird verworfen')
    expect(await own(profile)).toMatchObject({ genres: ['krimi-thriller', 'sachbuch'], genreOther: null })
    await profile.passStep('weekends-genre')
  })

  it('allows every genre at once and none, refuses repeats and unknown genres, and keeps what was there', async () => {
    // No maximum: ten of the Orga's genres are stored as they come.
    const many = ['lyrik', 'klassiker', 'romance', 'sachbuch', 'fantasy-sf', 'krimi-thriller', 'young-adult', 'biografie-memoir', 'historischer-roman', 'literarische-fiktion']
    expect(await profile.setGenres(many)).toEqual({ error: null, field: null })
    expect((await own(profile)).genres).toEqual(many)
    await profile.setGenres(['krimi-thriller', 'sachbuch'])
    expect(await profile.setGenres(['lyrik', 'lyrik'])).toEqual({
      error: 'Jedes Genre kannst du nur einmal wählen.',
      field: 'genres',
    })
    expect(await profile.setGenres(['horror' as Genre])).toEqual({
      error: 'Bitte wähle Genres aus der Liste.',
      field: 'genres',
    })
    expect(await own(profile)).toMatchObject({ genres: ['krimi-thriller', 'sachbuch'] })
    // A genre is a bonus: none is as good as none.
    expect(await profile.setGenres([])).toEqual({ error: null, field: null })
    expect(await own(profile)).toMatchObject({ genres: [] })
    await profile.setGenres(['krimi-thriller', 'sachbuch'])
  })

  it('completes with her name, her birthday and her city alone', async () => {
    // A member of her own, with no genre, no book and no photo: the wizard may leave all of it.
    const mina = await signUpMember('Mina Muster')
    const hers = createProfile(mina.client)
    expect(await hers.completeProfile()).toEqual({
      completedAt: null,
      error: 'Für dein Profil fehlt noch: Geburtsdatum und Wohnort.',
      missing: ['birth_date', 'city'],
    })
    expect(await hers.saveAboutYou({ name: 'Mina Muster', birthDate: born34, city: FREIBURG })).toEqual({
      error: null,
      field: null,
    })
    const done = await hers.completeProfile()
    expect(done.error).toBeNull()
    expect(done.completedAt).toEqual(expect.any(String))
    expect(resumeStep(await own(hers))).toBe('done')
  })

  it('saves a book list in order, leaving the empty fields out', async () => {
    const saved = await profile.setBooks('top', [
      { title: 'Middlemarch', author: 'George Eliot' },
      { title: '   ', author: '' },
      { title: ' Stoner ', author: ' ' },
      { title: 'Die Wand', author: 'Marlen Haushofer' },
    ])
    // The list comes back as the database now holds it, so the screens show what was stored.
    const stored = [
      { title: 'Middlemarch', author: 'George Eliot', cover: null },
      { title: 'Stoner', author: null, cover: null },
      { title: 'Die Wand', author: 'Marlen Haushofer', cover: null },
    ]
    expect(saved).toEqual({ error: null, field: null, books: stored })
    expect((await own(profile)).topBooks).toEqual(stored)
  })

  it('refuses an eleventh book and keeps the list as it was', async () => {
    const eleven = Array.from({ length: 11 }, (_, n) => ({ title: `Buch ${n + 1}` }))
    expect(await profile.setBooks('top', eleven)).toEqual({
      error: 'Höchstens zehn Bücher pro Liste.',
      field: 'books',
      books: null,
    })
    expect(await profile.setBooks('top', [{ title: 'x'.repeat(121) }])).toEqual({
      error: 'Jedes Buch braucht einen Titel mit höchstens 120 Zeichen.',
      field: 'books',
      books: null,
    })
    expect((await own(profile)).topBooks).toHaveLength(3)
    await profile.passStep('top')
  })

  it('takes ten books in every list, and the optional two down to none', async () => {
    const ten = Array.from({ length: 10 }, (_, n) => ({ title: `Buch ${n + 1}`, author: n % 2 ? `Autor ${n}` : null }))
    expect((await profile.setBooks('hate', ten)).books).toHaveLength(10)
    expect((await profile.setBooks('hate', [])).books).toEqual([])
    const kept = (await own(profile)).topBooks
    expect((await profile.setBooks('top', ten)).books?.map((b) => b.title)).toEqual(ten.map((b) => b.title))
    expect((await own(profile)).topBooks).toHaveLength(10)
    await profile.setBooks('top', kept.map(({ title, author }) => ({ title, author })))
    expect((await own(profile)).topBooks).toHaveLength(3)
  })

  it('keeps the books she could not stand apart, and lets her empty them', async () => {
    await profile.setBooks('hate', [{ title: 'Ulysses', author: 'James Joyce' }])
    expect((await own(profile)).hateBooks).toEqual([{ title: 'Ulysses', author: 'James Joyce', cover: null }])
    expect(await profile.setBooks('hate', [])).toEqual({ error: null, field: null, books: [] })
    expect((await own(profile)).hateBooks).toEqual([])
    await profile.passStep('hate')
    expect(resumeStep(await own(profile))).toBe('bio')
  })

  it('saves a bio up to 300 characters', async () => {
    expect(await profile.setBio('Liest am liebsten draußen.')).toEqual({ error: null, field: null })
    expect((await own(profile)).bio).toBe('Liest am liebsten draußen.')
    expect(await profile.setBio('x'.repeat(301))).toEqual({
      error: 'Dein Text darf höchstens 300 Zeichen lang sein.',
      field: 'bio',
    })
    expect(await profile.setBio('   ')).toEqual({ error: null, field: null })
    expect((await own(profile)).bio).toBeNull()
  })

  it('completes once everything required is there, and resumes at done', async () => {
    const completion = await profile.completeProfile()
    expect(completion.error).toBeNull()
    expect(completion.completedAt).toEqual(expect.any(String))

    const p = await own(profile)
    expect(p.isComplete).toBe(true)
    expect(p.completedAt).toBe(completion.completedAt)
    expect(resumeStep(p)).toBe('done')

    // Again: harmless, same moment.
    expect((await profile.completeProfile()).completedAt).toBe(completion.completedAt)
  })

  it('keeps a complete profile from being edited below the minimum', async () => {
    expect(await profile.setName('  ')).toEqual({
      error: 'Name, Geburtsdatum und Wohnort gehören zu deinem Profil und können nicht leer bleiben.',
      field: null,
    })
    // Everything else is a bonus and may go, the genres and the books with it.
    expect(await profile.setBooks('top', [])).toEqual({ error: null, field: null, books: [] })
    expect(await profile.setGenres([])).toEqual({ error: null, field: null })
    expect(await profile.setGenres(['klassiker', 'romance'])).toEqual({ error: null, field: null })
    expect(
      (await profile.setBooks('top', [{ title: 'Emma' }, { title: 'Persuasion' }, { title: 'Mansfield Park' }])).error,
    ).toBeNull()
  })

  it('leaves completing to the database: a member cannot write it herself', async () => {
    const { error } = await ida.client.from('profiles').update({ completed_at: null }).eq('id', ida.id)
    expect(error?.code).toBe('42501')
    expect((await own(profile)).isComplete).toBe(true)
  })
})

describe('weekends from invite codes', () => {
  it('gives whoever signs up with a weekend\'s code that weekend, read-only and ready for the wizard', async () => {
    const weekend = await createWeekend()
    const lotte = await signUpMember('Lotte Testerin', undefined, { weekendId: weekend })
    const p = await own(createProfile(lotte.client))
    expect(p.weekendIds).toEqual([weekend])
    expect(p.weekends).toEqual([
      expect.objectContaining({ id: weekend, volume: expect.any(Number), startsOn: '2026-05-01', endsOn: '2026-05-03', location: expect.stringContaining('Eifel') }),
    ])
    // The step asks nothing of her: the weekends come with the code and the genres are a bonus.
    expect(stepIsFilled('weekends-genre', { ...p, genres: [] })).toBe(true)
    expect(stepIsFilled('weekends-genre', { ...p, genres: ['lyrik'] })).toBe(true)
  })
})

describe('the profile photo', () => {
  let ida: Member
  let berit: Member
  let profile: Profile

  beforeAll(async () => {
    ida = await signUpMember('Ida Testerin')
    berit = await signUpMember('Berit Beispiel')
    profile = createProfile(ida.client)
  })

  it('uploads the cropped photo and serves it publicly', async () => {
    const { data, error } = await profile.uploadAvatar(tinyJpeg())
    expect(error).toBeNull()
    expect(data!.path).toMatch(new RegExp(`^${ida.id}/avatar-\\d+\\.jpg$`))

    const p = await own(profile)
    expect(p.avatarPath).toBe(data!.path)
    expect(p.avatarUrl).toBe(data!.url)

    // Public read: no session, no key, just the URL an <img> would load.
    const response = await fetch(data!.url)
    expect(response.status).toBe(200)
    const bytes = new Uint8Array(await response.arrayBuffer())
    expect([...bytes.slice(0, 3)]).toEqual(JPEG_MAGIC)
  })

  it('replaces it under a new URL, and deletes the old photo and its face', async () => {
    const before = await own(profile)
    const { data, error } = await profile.uploadAvatar(tinyJpeg())
    expect(error).toBeNull()
    expect(data!.url).not.toBe(before.avatarUrl)
    expect(data!.path).not.toBe(before.avatarPath)
    expect((await fetch(data!.url)).status).toBe(200)
    expect((await fetch(before.avatarUrl!)).status).toBe(400)
  })

  it('keeps the URL of the photo through any other profile write', async () => {
    const before = (await own(profile)).avatarUrl
    expect((await profile.setBio('Ich lese gern am Wasser.')).error).toBeNull()
    expect((await own(profile)).avatarUrl).toBe(before)
  })

  it('refuses anything but JPEG or WebP, and anything over 2 MB', async () => {
    const png = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' })
    expect(await profile.uploadAvatar(png)).toEqual({
      data: null,
      error: 'Bitte wähle ein Foto im Format JPEG oder WebP.',
    })

    const huge = new Blob([new Uint8Array(2 * 1024 * 1024 + 1)], { type: 'image/jpeg' })
    expect(await profile.uploadAvatar(huge)).toEqual({
      data: null,
      error: 'Das Foto ist zu groß. Es darf höchstens 2 MB haben.',
    })
  })

  it('cannot be overwritten by another member', async () => {
    const path = (await own(profile)).avatarPath!
    const { error } = await berit.client.storage
      .from('avatars')
      .upload(path, tinyJpeg(), { upsert: true, contentType: 'image/jpeg' })
    expect(error).not.toBeNull()

    const { error: removeError, data } = await berit.client.storage
      .from('avatars')
      .remove([path])
    // Storage answers a delete it may not do with "nothing deleted", not an error.
    expect(removeError === null ? data : []).toEqual([])
    expect((await fetch((await own(profile)).avatarUrl!)).status).toBe(200)
  })

  it('goes back to the initials when removed: object and path both gone', async () => {
    const url = (await own(profile)).avatarUrl!
    expect(await profile.removeAvatar()).toEqual({ error: null, field: null })

    const p = await own(profile)
    expect(p.avatarPath).toBeNull()
    expect(p.avatarUrl).toBeNull()
    expect((await fetch(url)).ok).toBe(false)
  })
})

describe('a member completed by the fixture', () => {
  it('is complete, which is what the other suites build on', async () => {
    const member = await signUpMember('Fixture Frieda')
    await completeMember(member)
    const p = await own(createProfile(member.client))
    expect(p.isComplete).toBe(true)
    expect(resumeStep(p)).toBe('done')
  })
})

/**
 * The host (Gastgeberin) is at every weekend, so she picks none (SPEC.md §4.2):
 * her profile completes without a weekend and she may clear the ones she
 * picked; a member still may not. The host is made server-side (README); the
 * picked; a member still may not. The host is made server-side (README), and
 * she steps aside for the length of each of these tests and comes back after
 * them: `withHost` makes that window exclusive (issue #99), since another file
 * makes a member of its own the host at the same time.
 */
describe('the host and her weekends', () => {
  let nina: Member

  beforeAll(async () => {
    nina = await signUpMember('Nina Gastgeberin')
    await sql(`update public.accounts set role = 'admin' where id = $1`, [nina.id])
  })

  it('reads as the host in her own profile; a member does not', async () => {
    await withHost(nina.id, async () => {
      expect((await own(createProfile(nina.client))).isHost).toBe(true)
      const ida = await signUpMember('Ida Testerin')
      expect((await own(createProfile(ida.client))).isHost).toBe(false)
    })
  })

  it('completes her profile without a weekend, and so does a member now', async () => {
    await withHost(nina.id, async () => {
      const profile = createProfile(nina.client)
      expect(await profile.saveAboutYou({ name: 'Nina', birthDate: born34, city: FREIBURG })).toEqual({ error: null, field: null })
      expect(await profile.setGenres(['lyrik'])).toEqual({ error: null, field: null })
      expect(await profile.setBooks('top', EMMA3)).toMatchObject({ error: null, field: null })
      const completion = await profile.completeProfile()
      expect(completion.error).toBeNull()
      const p = await own(profile)
      expect(p).toMatchObject({ isComplete: true, isHost: true, weekendIds: [] })
      expect(resumeStep(p)).toBe('done')

      const ida = await signUpMember('Ida Testerin')
      const member = createProfile(ida.client)
      await member.saveAboutYou({ name: 'Ida', birthDate: born34, city: FREIBURG })
      await member.setGenres(['lyrik'])
      await member.setBooks('top', EMMA3)
      // Signed up with a code without a weekend: she has none, and needs none.
      expect(await member.completeProfile()).toMatchObject({ error: null, missing: [] })
      expect((await own(member)).weekendIds).toEqual([])
    })
  })
})

describe('Mehr über dich', () => {
  let lena: Member
  let profile: Profile

  beforeAll(async () => {
    lena = await signUpMember('Lena Mehr')
    profile = createProfile(lena.client)
  })

  it('starts empty: every field is optional', async () => {
    const p = await own(profile)
    expect(p.more).toEqual(NO_MORE)
    expect(p.handles).toEqual(NO_HANDLES)
  })

  it('saves the whole step and reads every field back', async () => {
    const saved = await profile.saveMore({
      screens: [SERIES, FILM, TYPED],
      subBooks: [{ title: 'Krieg und Frieden', author: 'Leo Tolstoi' }, { title: 'Ulysses', author: '' }],
      readingLanguage: 'mixed',
      drinks: ['matcha', 'andere'],
      drinkOther: 'Chai Latte',
      emojis: ['📚', '👩🏽‍💻', '🇩🇪'],
      hobbies: ['yoga', 'wandern', 'andere'],
      hobbyOther: 'Podcasts',
      readingFormats: ['print', 'audio'],
      pets: ['cat', 'rabbit'],
      subRange: '50_100',
      subCount: 87,
      // Auto-Buy-Autor:innen: one picked in the search (her Open Library key and top work), one typed as it is,
      // one place left empty (the blanks are left out when the list is saved).
      autobuyAuthors: [
        { name: 'Rebecca Yarros', olKey: 'OL7825177A', topWork: 'Iron Flame' },
        { name: 'Lotta Petersen' },
        { name: '', olKey: null, topWork: null },
      ],
      // The city she would like to live in (trimmed) and the book she recommends, with her sentence.
      dreamCity: '  Lissabon ',
      recommend: { title: 'Die Mitternachtsbibliothek', author: 'Matt Haig', note: ' Hat mich getröstet. ' },
      instagram: 'https://www.instagram.com/Lena.Liest/',
      goodreads: 'Lena M.',
      reado: 'https://reado.app/de/profile/Lena_Liest',
      tiktok: 'https://www.tiktok.com/@Lena.Liest?lang=de',
      fable: 'https://fable.co/fabler/Lena-123456789?referralID=x',
      bookie: 'www.bookie.de/profil/lena',
    })
    expect(saved).toEqual({
      error: null,
      field: null,
      subBooks: [
        { title: 'Krieg und Frieden', author: 'Leo Tolstoi', cover: null },
        { title: 'Ulysses', author: null, cover: null },
      ],
      screens: [SERIES, FILM, TYPED].map(readBack),
      recommend: RECOMMENDED,
    })
    const p = await own(profile)
    expect(p.more).toEqual({
      screens: [SERIES, FILM, TYPED].map(readBack),
      subBooks: [
        { title: 'Krieg und Frieden', author: 'Leo Tolstoi', cover: null },
        { title: 'Ulysses', author: null, cover: null },
      ],
      readingLanguage: 'mixed',
      drinks: ['matcha', 'andere'],
      drinkOther: 'Chai Latte',
      emojis: ['📚', '👩🏽‍💻', '🇩🇪'],
      hobbies: ['yoga', 'wandern', 'andere'],
      hobbyOther: 'Podcasts',
      readingFormats: ['print', 'audio'],
      pets: ['cat', 'rabbit'],
      subRange: '50_100',
      subCount: 87,
      autobuyAuthors: [
        { name: 'Rebecca Yarros', olKey: 'OL7825177A', topWork: 'Iron Flame' },
        { name: 'Lotta Petersen', olKey: null, topWork: null },
      ],
      dreamCity: 'Lissabon',
      recommend: RECOMMENDED,
    })
    // Each handle as its platform has it: no URL, no @, lower case (READO as typed).
    expect(p.handles).toEqual({
      instagram: 'lena.liest',
      goodreads: 'Lena M.',
      reado: 'Lena_Liest',
      tiktok: 'lena.liest',
      fable: 'lena-123456789',
      bookie: 'https://www.bookie.de/profil/lena',
    })
  })

  it('refuses what the rules do not allow, on the field it belongs to', async () => {
    expect(await profile.setMore({ ...NO_MORE, emojis: ['📚📚'] })).toEqual({
      error: 'Bis zu drei verschiedene Emojis, nur Emojis.',
      field: 'emojis',
    })
    expect(await profile.setMore({ ...NO_MORE, drinks: ['andere'], drinkOther: null })).toEqual({
      error: 'Bitte schreib dazu, welchen Drink du meinst.',
      field: 'drinkOther',
    })
    // Serien & Filme: none to ten (two are fine); one entry or title once.
    expect((await profile.setMore({ ...NO_MORE, screens: [{ title: 'Eins' }, { title: 'Zwei' }] })).error).toBeNull()
    expect((await profile.setMore({ ...NO_MORE, screens: [{ title: 'Eins' }] })).error).toBeNull()
    await profile.setMore(NO_MORE)
    expect(await profile.setMore({ ...NO_MORE, screens: [{ title: 'Eins' }, { title: 'Zwei' }, { title: ' eins' }] })).toEqual({
      error: 'Jede Serie und jeden Film kannst du nur einmal wählen.',
      field: 'screens',
    })
    // Lese-Format, Haustiere, SuB-Höhe: the database's keys and the range that must follow the number.
    expect(await profile.setMore({ ...NO_MORE, pets: ['none', 'dog'] })).toEqual({
      error: '„Keine“ und ein Haustier passen nicht zusammen.',
      field: 'pets',
    })
    expect(await profile.setMore({ ...NO_MORE, subRange: '200plus', subCount: 87 })).toEqual({
      error: 'Die Zahl passt nicht zum gewählten Bereich.',
      field: 'subCount',
    })
    expect(await profile.setMore({ ...NO_MORE, subRange: 'lt20', subCount: 10000 })).toMatchObject({ field: 'subCount' })
    expect((await profile.setMore({ ...NO_MORE, readingFormats: ['print', 'print'] })).field).toBe('readingFormats')
    // Auto-Buy-Autor:innen: at most ten, and none twice (the same name in another word order is the same author).
    expect(await profile.setMore({ ...NO_MORE, autobuyAuthors: [{ name: 'Colleen Hoover' }, { name: 'Hoover, Colleen' }] })).toEqual({
      error: 'Jede Autorin und jeden Autor kannst du nur einmal wählen.',
      field: 'autobuyAuthors',
    })
    expect(
      await profile.setMore({ ...NO_MORE, autobuyAuthors: Array.from({ length: 11 }, (_, n) => ({ name: `Autor ${n}` })) }),
    ).toEqual({ error: 'Höchstens zehn Autor:innen.', field: 'autobuyAuthors' })
    expect((await profile.setMore({ ...NO_MORE, autobuyAuthors: [{ name: 'x'.repeat(121) }] })).field).toBe('autobuyAuthors')
    // The city she would like to live in: at most 60 characters. The recommended book: her sentence at most 200.
    expect(await profile.setMore({ ...NO_MORE, dreamCity: 'x'.repeat(61) })).toEqual({
      error: 'Die Stadt darf höchstens 60 Zeichen lang sein.',
      field: 'dreamCity',
    })
    expect(await profile.setRecommended({ title: 'Emma', note: 'x'.repeat(201) })).toMatchObject({
      error: 'Dein Satz darf höchstens 200 Zeichen lang sein.',
      field: 'recommend',
    })
    expect(await profile.setRecommended({ title: 'x'.repeat(201) })).toMatchObject({ field: 'recommend' })
    expect((await own(profile)).more.recommend).toMatchObject({ title: 'Die Mitternachtsbibliothek' })
    expect((await profile.setHandles({ ...NO_HANDLES, instagram: 'lena liest' })).error).toBe(
      'Das ist kein Instagram-Name. Erlaubt sind Buchstaben, Ziffern, Punkt und Unterstrich, bis zu 30 Zeichen.',
    )
    expect(
      await profile.saveMore({ ...NO_MORE, ...NO_HANDLES, subBooks: [], instagram: 'lena', goodreads: 'x'.repeat(41) }),
    ).toMatchObject({ error: 'Dein Goodreads-Eintrag darf höchstens 40 Zeichen lang sein.', field: 'goodreads' })
    expect((await profile.setHandles({ ...NO_HANDLES, goodreads: 'https://example.com/lena' })).error).toBe(
      'Das ist kein Link zu Goodreads. Trag den Link zu deinem Profil dort ein.',
    )
    // A READO link belongs to the READO field.
    expect(await profile.saveMore({ ...NO_MORE, ...NO_HANDLES, subBooks: [], goodreads: 'reado.app/de/profile/lena' })).toMatchObject({
      field: 'goodreads',
    })
    expect((await profile.setHandles({ ...NO_HANDLES, reado: 'lena liest' })).error).toMatch(/kein READO-Name/)
    expect((await profile.setHandles({ ...NO_HANDLES, fable: 'ab' })).error).toMatch(/kein Link zu einem Fable-Profil/)
    expect((await profile.setHandles({ ...NO_HANDLES, bookie: 'https://example.com/x' })).error).toMatch(/kein Bookie-Name/)
    expect((await profile.setHandles({ ...NO_HANDLES, tiktok: 'lena.' })).error).toMatch(/kein TikTok-Name/)
  })

  it('keeps a link to her Goodreads profile as she gave it, trimmed', async () => {
    const link = 'https://www.goodreads.com/user/show/12345678-lena-liest-sehr-gerne'
    expect((await profile.setHandles({ ...NO_HANDLES, instagram: 'lena', goodreads: ` ${link} ` })).data).toEqual({
      ...NO_HANDLES,
      instagram: 'lena',
      goodreads: link,
    })
    expect((await own(profile)).handles.goodreads).toBe(link)
  })

  it('clears it all again', async () => {
    expect(await profile.saveMore({ ...NO_MORE, subBooks: [], instagram: '', goodreads: ' ', reado: '', tiktok: ' ', fable: null, bookie: null })).toEqual({
      error: null,
      field: null,
      subBooks: [],
      screens: [],
      recommend: null,
    })
    const p = await own(profile)
    expect(p.more).toEqual(NO_MORE)
    expect(p.handles).toEqual(NO_HANDLES)
  })
})
