import { beforeAll, describe, expect, it } from 'vitest'
import {
  OPTION_ERROR_KEYS,
  choiceOptions,
  createOptions,
  keyAsLabel,
  moveOption,
  offeredOptions,
  optionNames,
  readCachedOptions,
  tidyLabel,
  translateOptionError,
  writeCachedOptions,
  type ProfileOption,
} from '@/data/options'
import { createProfile } from '@/data/profile'
import { createMembers } from '@/data/members'
import { completeMember, signUpMember, type Member } from './support/member'
import { TEST_OPTION_PREFIX, sql } from './support/stack'

/**
 * The profile's choices (owner's test round 2): genres, drinks and hobbies are the Orga's lists in
 * `profile_options`. Every rule is covered by supabase/tests/profile_options_test.sql; here the
 * helpers the screens use, and each call once from the client with the German a screen shows.
 * The options a run adds start with TEST_OPTION_PREFIX, which the global sweep removes again.
 */

const option = (kind: ProfileOption['kind'], key: string, label: string, position: number, retired = false): ProfileOption => ({
  id: `${kind}:${key}`,
  kind,
  key,
  label,
  position,
  retired,
})

const LISTS: ProfileOption[] = [
  option('genre', 'lyrik', 'Lyrik', 2),
  option('genre', 'klassiker', 'Klassiker', 1),
  option('genre', 'horror', 'Horror', 3, true),
  option('genre', 'sachbuch', 'Sachbuch', 4),
  option('drink', 'tee', 'Tee', 1),
]

describe('the helpers', () => {
  it('offer a kind in its order, without the retired ones', () => {
    expect(offeredOptions(LISTS, 'genre').map((o) => o.key)).toEqual(['klassiker', 'lyrik', 'sachbuch'])
    expect(offeredOptions(LISTS, 'drink').map((o) => o.key)).toEqual(['tee'])
    expect(offeredOptions(LISTS, 'hobby')).toEqual([])
  })

  it('keep a retired option on the form of the one who has it, after the offered ones', () => {
    expect(choiceOptions(LISTS, 'genre', ['horror', 'lyrik']).map((o) => o.key)).toEqual([
      'klassiker',
      'lyrik',
      'sachbuch',
      'horror',
    ])
    expect(choiceOptions(LISTS, 'genre', ['lyrik']).map((o) => o.key)).not.toContain('horror')
  })

  it('name keys by their labels, retired ones too, and "andere" by her own word', () => {
    expect(optionNames(LISTS, 'genre', ['horror', 'lyrik', 'andere'], 'Briefromane', 'Andere')).toEqual([
      'Horror',
      'Lyrik',
      'Briefromane',
    ])
    expect(optionNames(LISTS, 'genre', ['andere'], null, 'Andere')).toEqual(['Andere'])
    // A key nobody knows yet (the lists not loaded) still reads.
    expect(optionNames([], 'drink', ['red-bull'], null, 'Andere')).toEqual(['Red bull'])
    expect(keyAsLabel('young-adult')).toBe('Young adult')
  })

  it('move one place within the offered ones, and not past an edge', () => {
    const up = moveOption(LISTS, 'genre:lyrik', -1)
    expect(offeredOptions(up, 'genre').map((o) => o.key)).toEqual(['lyrik', 'klassiker', 'sachbuch'])
    expect(offeredOptions(moveOption(up, 'genre:lyrik', -1), 'genre').map((o) => o.key)).toEqual([
      'lyrik',
      'klassiker',
      'sachbuch',
    ])
    expect(moveOption(LISTS, 'genre:horror', 1)).toEqual(LISTS)
  })

  it('tidy a label as the database stores it', () => {
    expect(tidyLabel('  Märchen   &  Sagen ')).toBe('Märchen & Sagen')
  })

  it('keep the lists on the device, and ignore what is not a list', () => {
    const store = new Map<string, string>()
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) }
    expect(readCachedOptions(storage)).toEqual([])
    writeCachedOptions(storage, LISTS)
    expect(readCachedOptions(storage)).toEqual(LISTS)
    store.set('trappist.profileOptions', '{"no":"list"}')
    expect(readCachedOptions(storage)).toEqual([])
    store.set('trappist.profileOptions', 'not json')
    expect(readCachedOptions(storage)).toEqual([])
    expect(readCachedOptions(null)).toEqual([])
  })

  it('word every refusal in German', () => {
    expect(OPTION_ERROR_KEYS.length).toBeGreaterThan(0)
    for (const key of OPTION_ERROR_KEYS) expect(translateOptionError(key)).not.toMatch(/option_/)
    expect(translateOptionError('option_label_taken')).toBe('Das gibt es in dieser Liste schon.')
    expect(translateOptionError('admin_only')).toBe('Das kann nur die Orga.')
  })
})

describe('the lists on the stack', () => {
  let nina: Member
  let lena: Member
  let mia: Member
  let orga: ReturnType<typeof createOptions>
  const tag = (word: string) => `${TEST_OPTION_PREFIX} ${word}`

  beforeAll(async () => {
    nina = await signUpMember('Nina Orga')
    await sql(`update public.accounts set role = 'admin' where id = $1`, [nina.id])
    lena = await signUpMember('Lena Leserin')
    mia = await signUpMember('Mia Leserin')
    for (const m of [lena, mia]) await completeMember(m)
    orga = createOptions(nina.client)
  })

  it('are read by every member: the seeded genres, drinks and hobbies, as they were', async () => {
    const result = await createOptions(lena.client).list()
    expect(result.error).toBeNull()
    const lists = result.data!
    expect(offeredOptions(lists, 'drink').slice(0, 4).map((o) => o.key)).toEqual(['kaffee', 'matcha', 'tee', 'red-bull'])
    expect(lists.find((o) => o.kind === 'genre' && o.key === 'krimi-thriller')?.label).toBe('Krimi & Thriller')
    expect(lists.some((o) => o.kind === 'hobby' && o.key === 'tanzen')).toBe(true)
  })

  it('are the Orga\'s to change: a member is refused in German', async () => {
    const member = createOptions(lena.client)
    expect((await member.adminList()).error).toBe('Das kann nur die Orga.')
    expect((await member.add('genre', tag('Horror'))).error).toBe('Das kann nur die Orga.')
  })

  it('take a new option, which a member then sees and picks', async () => {
    const added = await orga.add('genre', `  ${tag('Hörbücher')} `)
    expect(added.error).toBeNull()
    const id = added.data!
    const lists = (await createOptions(lena.client).list()).data!
    const mine = lists.find((o) => o.id === id)!
    expect(mine.label).toBe(tag('Hörbücher'))
    expect(mine.key).toMatch(/^vitest-[0-9a-f]{6}-hoerbuecher$/)
    expect(offeredOptions(lists, 'genre').at(-1)?.id).toBe(id)

    expect(await createProfile(lena.client).setGenres(['lyrik', mine.key])).toEqual({ error: null, field: null })
    expect((await orga.add('genre', tag('hörbücher'))).error).toBe('Das gibt es in dieser Liste schon.')
    expect((await orga.add('genre', ' ')).error).toBe('Bitte gib eine Bezeichnung ein.')
  })

  it('rename an option on every profile that has it, the key unchanged', async () => {
    const lists = (await orga.adminList()).data!
    const opt = lists.find((o) => o.label === tag('Hörbücher'))!
    expect(opt.members).toBe(1)
    expect(await orga.rename(opt.id, tag('Hörspiele'))).toEqual({ error: null })
    const after = (await orga.adminList()).data!.find((o) => o.id === opt.id)!
    expect(after).toMatchObject({ key: opt.key, label: tag('Hörspiele') })
    const sheet = await createMembers(mia.client).getMemberProfile(lena.id)
    expect(sheet.data?.genres).toContain(opt.key)
  })

  it('order the offered ones', async () => {
    const before = offeredOptions((await orga.adminList()).data!, 'genre')
    const last = before.at(-1)!
    expect(await orga.move(last.id, -1)).toEqual({ error: null })
    const after = offeredOptions((await orga.adminList()).data!, 'genre')
    expect(after.at(-2)?.id).toBe(last.id)
    expect(await orga.move(last.id, 1)).toEqual({ error: null })
  })

  it('retire one that is used: it stays on her profile, nobody else may pick it', async () => {
    const opt = (await orga.adminList()).data!.find((o) => o.label === tag('Hörspiele'))!
    expect(await orga.retire(opt.id)).toEqual({ error: null })
    const lists = (await createOptions(mia.client).list()).data!
    expect(offeredOptions(lists, 'genre').some((o) => o.id === opt.id)).toBe(false)
    expect(lists.find((o) => o.id === opt.id)).toMatchObject({ retired: true, label: tag('Hörspiele') })

    const lenaProfile = await sql<{ genres: string[] }>('select genres from public.profiles where id = $1', [lena.id])
    expect(lenaProfile[0]!.genres).toEqual(['lyrik', opt.key])
    // She keeps it while changing the rest; Mia cannot pick it.
    expect(await createProfile(lena.client).setGenres(['klassiker', opt.key])).toEqual({ error: null, field: null })
    expect(await createProfile(mia.client).setGenres(['lyrik', opt.key])).toEqual({
      error: 'Bitte wähle Genres aus der Liste.',
      field: 'genres',
    })

    // The Protokoll tells of all of it.
    const log = await sql<{ action: string; detail: Record<string, unknown> }>(
      `select action, detail from public.admin_log where target_id = $1 order by at`,
      [opt.id],
    )
    expect(log.map((l) => l.action)).toEqual(['option_added', 'option_renamed', 'option_retired'])
    expect(log.at(-1)!.detail).toMatchObject({ kind: 'genre', members: 1 })
  })

  it('restore a retired one, at the end of its list', async () => {
    const opt = (await orga.adminList()).data!.find((o) => o.label === tag('Hörspiele'))!
    expect(await orga.restore(opt.id)).toEqual({ error: null })
    const offered = offeredOptions((await orga.adminList()).data!, 'genre')
    expect(offered.at(-1)?.id).toBe(opt.id)
    expect(await orga.retire(opt.id)).toEqual({ error: null })
  })
})
