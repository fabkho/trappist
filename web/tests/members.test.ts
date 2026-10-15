import { randomUUID } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import { createMembers, MEMBER_UNAVAILABLE, type MapMember } from '@/data/members'
import { ageFrom, createProfile } from '@/data/profile'
import { NO_MORE } from '@/data/more'
import { completeMember, FREIBURG, GREIFSWALD, signUpMember, type CompletedProfile, type Member } from './support/member'
import { tinyJpeg } from './support/photo'
import { connectMembers } from './support/conversation'

/**
 * The map and the profile sheet, through the data layer the screens use
 * (#10–#13): who is on the map for whom, what a marker carries, and what the
 * sheet shows of a member — never anything of her account. Nothing here counts
 * the members: the local database holds others (the seed, manual testing).
 */

const KM_PER_DEGREE = 111.32

/** The Serien & Filme of the „Mehr über dich" fixture, tagged per run (three: the list is none or three to ten). */
const tag = randomUUID().slice(0, 8)
const SERIES = `Testserie Eins ${tag}`
const SCREENS = [{ title: SERIES, kind: 'tv', tmdbId: 67070, year: 2016 } as const, { title: `Testfilm Zwei ${tag}` }, { title: `Testtitel Drei ${tag}` }]

/** Rough distance in km, good enough to say "within the jitter". */
function kmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const dLat = (a.lat - b.lat) * KM_PER_DEGREE
  const dLng = (a.lng - b.lng) * KM_PER_DEGREE * Math.cos((a.lat * Math.PI) / 180)
  return Math.hypot(dLat, dLng)
}

describe('the map', () => {
  let ida: Member
  let berit: Member
  let nora: Member
  let beritFilled: CompletedProfile

  beforeAll(async () => {
    ida = await signUpMember('Ida Testerin')
    berit = await signUpMember('Berit Beispiel')
    nora = await signUpMember('Nora Neu')
    await completeMember(ida)
    beritFilled = await completeMember(berit)
  })

  const find = (list: MapMember[], id: string) => list.find((m) => m.id === id)

  it('shows a complete member another complete member, with what a marker needs', async () => {
    const { data, error } = await createMembers(ida.client).listMapMembers()
    expect(error).toBeNull()
    const marker = find(data!, berit.id)!

    expect(marker).toEqual({
      id: berit.id,
      name: 'Berit Beispiel',
      age: ageFrom(beritFilled.birthDate),
      city: FREIBURG.name,
      lat: expect.any(Number),
      lng: expect.any(Number),
      city2: null,
      lat2: null,
      lng2: null,
      avatarUrl: null,
      weekendIds: [beritFilled.weekendId],
      isMe: false,
      isHost: false,
    })
  })

  it('puts her pin near her city, never on its centre', async () => {
    const { data } = await createMembers(ida.client).listMapMembers()
    const marker = find(data!, berit.id)!
    expect(kmBetween(marker, FREIBURG)).toBeLessThanOrEqual(2.05)
    expect([marker.lat, marker.lng]).not.toEqual([FREIBURG.lat, FREIBURG.lng])
  })

  it('shows her herself, marked as herself, and only herself so', async () => {
    const { data } = await createMembers(ida.client).listMapMembers()
    expect(find(data!, ida.id)?.isMe).toBe(true)
    expect(data!.filter((m) => m.isMe).map((m) => m.id)).toEqual([ida.id])
  })

  it('leaves a member who has not finished off everybody’s map', async () => {
    const { data } = await createMembers(ida.client).listMapMembers()
    expect(find(data!, nora.id)).toBeUndefined()
  })

  it('shows a member who has not finished nobody, not even herself', async () => {
    expect(await createMembers(nora.client).listMapMembers()).toEqual({ data: [], error: null })
  })

  it('carries her photo, versioned like her own profile’s', async () => {
    const own = createProfile(berit.client)
    const uploaded = await own.uploadAvatar(tinyJpeg())
    expect(uploaded.error).toBeNull()
    try {
      const { data } = await createMembers(ida.client).listMapMembers()
      const ownUrl = (await own.getOwnProfile()).data!.avatarUrl
      expect(find(data!, berit.id)!.avatarUrl).toBe(ownUrl)
      expect((await createMembers(ida.client).getMemberProfile(berit.id)).data!.avatarUrl).toBe(ownUrl)
    } finally {
      await own.removeAvatar()
    }
  })

  it('opens both ways the moment she finishes', async () => {
    await completeMember(nora)
    const seen = await createMembers(ida.client).listMapMembers()
    expect(find(seen.data!, nora.id)?.isMe).toBe(false)
    const sees = await createMembers(nora.client).listMapMembers()
    expect(find(sees.data!, ida.id)).toBeDefined()
    expect(find(sees.data!, nora.id)?.isMe).toBe(true)
  })
})

describe('the profile sheet', () => {
  let ida: Member
  let berit: Member
  let nora: Member
  let beritFilled: CompletedProfile

  beforeAll(async () => {
    ida = await signUpMember('Ida Testerin')
    berit = await signUpMember('Berit Beispiel')
    nora = await signUpMember('Nora Neu')
    await completeMember(ida)
    beritFilled = await completeMember(berit, {
      genres: ['lyrik', 'andere'],
      genreOther: 'Briefromane',
      hate: [{ title: 'Ulysses', author: 'James Joyce' }, { title: 'Moby Dick' }],
      bio: 'Ich lese am liebsten laut vor.',
    })
  })

  it('shows everything the sheet draws, in the shape ProfileBody takes', async () => {
    const { data, error } = await createMembers(ida.client).getMemberProfile(berit.id)
    expect(error).toBeNull()
    expect(data).toEqual({
      id: berit.id,
      name: 'Berit Beispiel',
      age: ageFrom(beritFilled.birthDate),
      // Day and month only: the year of birth is hers and the Orga's.
      birthday: beritFilled.birthDate.slice(5),
      job: null,
      city: FREIBURG.name,
      // Her second place is optional; this fixture has none.
      city2: null,
      avatarUrl: null,
      /**
       * Her weekends as they read: „Volume N“ for a numbered one (a title of its own would stand here,
       * owner's round r10), with when each was. `createWeekend()` in tests/support/stack.ts makes
       * Berit's for 1–3 May 2026.
       */
      weekends: [
        {
          id: beritFilled.weekendId,
          title: beritFilled.weekendTitle,
          volume: beritFilled.weekendVolume,
          starts_on: '2026-05-01',
        },
      ],
      genres: ['lyrik', 'andere'],
      genreOther: 'Briefromane',
      // A book without a pick from the search has no ISBN and no Klappentext.
      topBooks: beritFilled.top.map((b) => ({ ...b, isbn: null, blurb: null })),
      hateBooks: beritFilled.hate.map((b) => ({ ...b, isbn: null, blurb: null })),
      bio: 'Ich lese am liebsten laut vor.',
      isHost: false,
      more: NO_MORE,
      // Not connected: no handles.
      handles: null,
    })
  })

  it('carries nothing of her account and no way to reach her', async () => {
    const { data } = await createMembers(ida.client).getMemberProfile(berit.id)
    // An allow-list: anything added to the sheet has to be considered here first.
    // isHost is a public fact (the "Gastgeberin" label), not an account field.
    expect(Object.keys(data!).sort()).toEqual([
      'age',
      'avatarUrl',
      'bio',
      'birthday',
      'city',
      'city2',
      'genreOther',
      'genres',
      'handles',
      'hateBooks',
      'id',
      'isHost',
      'job',
      'more',
      'name',
      'topBooks',
      'weekends',
    ])
    expect(JSON.stringify(data)).not.toContain(berit.email)
  })

  it('shows her Beruf and her birthday as day and month, never the year', async () => {
    expect(await createProfile(berit.client).setJob(' Lektorin ')).toEqual({ error: null, field: null })
    const { data } = await createMembers(ida.client).getMemberProfile(berit.id)
    expect(data).toMatchObject({ job: 'Lektorin', birthday: '06-15' })
    expect(JSON.stringify(data)).not.toContain(beritFilled.birthDate)
    expect(JSON.stringify(data)).not.toContain(beritFilled.birthDate.slice(0, 4) + '-')
    // Her own sheet carries them as well.
    expect((await createMembers(berit.client).getMemberProfile(berit.id)).data).toMatchObject({ job: 'Lektorin', birthday: '06-15' })
    await createProfile(berit.client).setJob(null)
  })

  it('does not open for a member who has not finished, nor to her', async () => {
    expect(await createMembers(ida.client).getMemberProfile(nora.id)).toEqual({
      data: null,
      error: MEMBER_UNAVAILABLE,
    })
    expect(await createMembers(nora.client).getMemberProfile(berit.id)).toEqual({
      data: null,
      error: MEMBER_UNAVAILABLE,
    })
  })

  it('reads an unknown or malformed id as nobody', async () => {
    const members = createMembers(ida.client)
    expect((await members.getMemberProfile('00000000-0000-4000-8000-000000000000')).error).toBe(
      MEMBER_UNAVAILABLE,
    )
    expect((await members.getMemberProfile('not-an-id')).error).toBe(MEMBER_UNAVAILABLE)
  })
})

describe('Mehr über dich on the sheet', () => {
  let ida: Member
  let berit: Member
  let nora: Member

  beforeAll(async () => {
    ida = await signUpMember('Ida Testerin')
    berit = await signUpMember('Berit Beispiel')
    nora = await signUpMember('Nora Nachbarin')
    for (const m of [ida, berit, nora]) await completeMember(m)
    const saved = await createProfile(berit.client).saveMore({
      screens: SCREENS,
      subBooks: [{ title: 'Ulysses', author: 'James Joyce' }],
      readingLanguage: 'de',
      drinks: ['tee'],
      drinkOther: null,
      emojis: ['🌊'],
      hobbies: ['schwimmen'],
      hobbyOther: null,
      readingFormats: ['ebook'],
      pets: ['none'],
      subRange: '100_200',
      subCount: 120,
      dreamCity: 'Lissabon',
      recommend: { title: 'Die Mitternachtsbibliothek', author: 'Matt Haig', note: 'Hat mich getröstet.' },
      instagram: '@berit.liest',
      goodreads: 'Berit B.',
      reado: 'berit_liest',
      tiktok: '@berit.liest',
      fable: 'https://fable.co/fabler/berit-123456789',
      bookie: 'bookie.de/profil/berit',
    })
    if (saved.error) throw new Error(saved.error)
    await connectMembers(ida, berit)
  })

  it('shows the public fields to everybody who may see her', async () => {
    const { data } = await createMembers(nora.client).getMemberProfile(berit.id)
    expect(data!.more).toMatchObject({
      screens: [
        { title: SERIES, kind: 'tv', tmdbId: 67070, year: 2016, cover: null },
        { title: SCREENS[1]!.title, kind: null, tmdbId: null, year: null, cover: null },
        { title: SCREENS[2]!.title, kind: null, tmdbId: null, year: null, cover: null },
      ],
      subBooks: [{ title: 'Ulysses', author: 'James Joyce' }],
      readingLanguage: 'de',
      emojis: ['🌊'],
      readingFormats: ['ebook'],
      pets: ['none'],
      subRange: '100_200',
      subCount: 120,
      dreamCity: 'Lissabon',
      recommend: { title: 'Die Mitternachtsbibliothek', author: 'Matt Haig', cover: null, note: 'Hat mich getröstet.' },
    })
  })

  it('shows her dream city and recommended book to nobody who may not see her, and not on the map', async () => {
    const stranger = await signUpMember('Nina Neu')
    expect((await createMembers(stranger.client).getMemberProfile(berit.id)).data).toBeNull()
    const { data: map } = await createMembers(ida.client).listMapMembers()
    expect(JSON.stringify(map)).not.toContain('Lissabon')
  })

  it('shows the five external links to a connected member only', async () => {
    expect((await createMembers(ida.client).getMemberProfile(berit.id)).data!.handles).toEqual({
      instagram: 'berit.liest',
      goodreads: 'Berit B.',
      reado: 'berit_liest',
      tiktok: 'berit.liest',
      fable: 'berit-123456789',
      bookie: 'https://bookie.de/profil/berit',
    })
    expect((await createMembers(nora.client).getMemberProfile(berit.id)).data!.handles).toBeNull()
    // And never on the map.
    const { data: map } = await createMembers(ida.client).listMapMembers()
    expect(JSON.stringify(map)).not.toContain('berit.liest')
  })
})

/**
 * Her second place (Testrunde 10). It runs last in this file: Berit keeps it from here on, and the
 * assertions above are about a member with one place.
 */
describe('the second place', () => {
  let ida: Member
  let berit: Member

  beforeAll(async () => {
    ida = await signUpMember('Ida Zweitort')
    berit = await signUpMember('Berit Zweitort')
    await completeMember(ida)
    await completeMember(berit)
    const profile = createProfile(berit.client)
    const { data: before, error } = await profile.getOwnProfile()
    if (!before) throw new Error(`Could not read the own profile: ${error}`)
    const saved = await profile.saveAboutYou({
      name: 'Berit Zweitort',
      birthDate: before.birthDate!,
      // The stored place goes back unchanged, so only the second pin is new.
      city: { name: before.city!, lat: before.lat!, lng: before.lng! },
      city2: GREIFSWALD,
    })
    if (saved.error) throw new Error(`Could not add the second place: ${saved.error}`)
  })

  it('gives the map a second pin at her second place, with its own city', async () => {
    const { data, error } = await createMembers(ida.client).listMapMembers()
    expect(error).toBeNull()
    const marker = data!.find((m) => m.id === berit.id)!
    expect(marker.city).toBe(FREIBURG.name)
    expect(marker.city2).toBe('Greifswald')
    // Her own jittered point, like the first one, and never the centre that was picked.
    expect(kmBetween({ lat: marker.lat2!, lng: marker.lng2! }, GREIFSWALD)).toBeLessThanOrEqual(2.05)
    expect([marker.lat2, marker.lng2]).not.toEqual([GREIFSWALD.lat, GREIFSWALD.lng])
    expect(kmBetween({ lat: marker.lat!, lng: marker.lng! }, FREIBURG)).toBeLessThanOrEqual(2.05)
  })

  it('names both cities on her sheet, and carries no point of hers', async () => {
    const { data, error } = await createMembers(ida.client).getMemberProfile(berit.id)
    expect(error).toBeNull()
    expect(data!.city).toBe(FREIBURG.name)
    expect(data!.city2).toBe('Greifswald')
    // The sheet draws names, not places: not a single point of hers is in it.
    expect(Object.keys(data!).filter((key) => /lat|lng/.test(key))).toEqual([])
  })

  it('takes the second place away again, and the map loses the pin', async () => {
    const profile = createProfile(berit.client)
    const { data: before } = await profile.getOwnProfile()
    await profile.saveAboutYou({
      name: 'Berit Zweitort',
      birthDate: before!.birthDate!,
      city: { name: before!.city!, lat: before!.lat!, lng: before!.lng! },
      city2: null,
    })
    const marker = (await createMembers(ida.client).listMapMembers()).data!.find((m) => m.id === berit.id)!
    expect([marker.city2, marker.lat2, marker.lng2]).toEqual([null, null, null])
    // The first pin stays where the database put it.
    expect(kmBetween({ lat: marker.lat!, lng: marker.lng! }, FREIBURG)).toBeLessThanOrEqual(2.05)
  })
})
