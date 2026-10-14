import { randomUUID } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import { createAccount } from '@/data/account'
import { createMatching, toReasons, reasonBook, type Reason } from '@/data/matching'
import { createProfile } from '@/data/profile'
import { FIXTURE_BIRTH_DATE, completeMember, signUpMember, type Member } from './support/member'

/**
 * „Was euch verbindet“ and the suggestions through the data layer Friends and
 * the sheet will use. supabase/tests/matching_test.sql covers the rules in full
 * (every kind, every exclusion, privacy); this proves the calls, the shapes and
 * the opt-out switch end to end.
 */

describe('matching', () => {
  let ida: Member
  let berit: Member
  let carla: Member
  // A title nobody else on the shared stack has, so Berit is Ida's best fit — and their third book is
  // unique to this run as well. The suite runs several files side by side on one stack (ci.yml,
  // `--maxWorkers=3`; vitest.config.ts two), and another file's fixture must not share a *second* book
  // with either of them: two shared books already put a stranger within thousandths of Berit's score
  // (measured 0.7286 against 0.7284), so the top suggestion hangs on the stack's own data — or, on an
  // exact tie, on `order by score desc, o.id`. `wizard-store.test.ts` leaves a member carrying
  // Middlemarch and "Der Zauberberg" in the fixture's city and genre: that was exactly Ida's third book
  // under the old arrangement, which is what turned this file red on CI while it stayed green here.
  const tag = randomUUID().slice(0, 8)
  const shared = `Das Probebuch ${tag}`
  const own = (who: string) => `Das eigene Buch ${who} ${tag}`

  beforeAll(async () => {
    ida = await signUpMember('Ida Abgleich')
    berit = await signUpMember('Berit Abgleich')
    carla = await signUpMember('Carla Unfertig')
    for (const m of [ida, berit]) {
      await completeMember(m)
      const saved = await createProfile(m.client).setBooks('top', [
        { title: 'Middlemarch', author: 'George Eliot' },
        { title: m === ida ? shared : shared.toUpperCase(), author: 'Hedda Probe' },
        { title: own(m === ida ? 'Ida' : 'Berit'), author: null },
      ])
      if (saved.error) throw new Error(saved.error)
    }
  })

  it('says what two members share, as data, from each side', async () => {
    const mine = await createMatching(ida.client).sharedWith(berit.id)
    expect(mine.error).toBeNull()
    expect(mine.data).toEqual(
      expect.arrayContaining([
        { kind: 'book', title: shared, author: 'Hedda Probe' },
        { kind: 'book', title: 'Middlemarch', author: 'George Eliot' },
        { kind: 'city', city: 'Freiburg im Breisgau' },
      ]),
    )
    // The rarer book first.
    expect(mine.data![0]).toEqual({ kind: 'book', title: shared, author: 'Hedda Probe' })

    const hers = await createMatching(berit.client).sharedWith(ida.id)
    expect(hers.data!.map((r) => r.kind)).toEqual(mine.data!.map((r) => r.kind))
    // Titles in her own spelling.
    expect(hers.data![0]).toEqual({ kind: 'book', title: shared.toUpperCase(), author: 'Hedda Probe' })

    // Never her date of birth, never a number to rank by.
    const json = JSON.stringify(mine.data)
    expect(json).not.toContain(FIXTURE_BIRTH_DATE)
    expect(json).not.toMatch(/score|age/)
  })

  it('has nothing to say about herself or a member she cannot see', async () => {
    expect(await createMatching(ida.client).sharedWith(ida.id)).toEqual({ data: null, error: null })
    expect(await createMatching(ida.client).sharedWith(carla.id)).toEqual({ data: null, error: null })
    expect(await createMatching(carla.client).sharedWith(ida.id)).toEqual({ data: null, error: null })
  })

  it('suggests the best fits first, with the same reasons as the sheet', async () => {
    const list = await createMatching(ida.client).suggestions()
    expect(list.error).toBeNull()
    expect(list.data!.length).toBeLessThanOrEqual(6)
    expect(list.data![0]!.memberId).toBe(berit.id)
    expect(list.data![0]!.reasons).toEqual((await createMatching(ida.client).sharedWith(berit.id)).data)
    expect(list.data!.some((s) => s.memberId === ida.id)).toBe(false)

    // An unfinished profile gets none.
    expect(await createMatching(carla.client).suggestions()).toEqual({ data: [], error: null })
  })

  it('leaves her out of everybody’s suggestions once she switches it off', async () => {
    const hers = createMatching(berit.client)
    expect(await hers.getInSuggestions()).toEqual({ data: true, error: null })

    expect(await hers.setInSuggestions(false)).toEqual({ data: false, error: null })
    expect(await hers.getInSuggestions()).toEqual({ data: false, error: null })
    const export_ = await createAccount(berit.client).exportData()
    expect(export_.data!.data.account.in_suggestions).toBe(false)

    const idas = createMatching(ida.client)
    expect((await idas.suggestions()).data!.some((s) => s.memberId === berit.id)).toBe(false)
    // The sheet still says what they share; she still gets her own suggestions.
    expect((await idas.sharedWith(berit.id)).data!.length).toBeGreaterThan(0)
    expect((await hers.suggestions()).data![0]!.memberId).toBe(ida.id)

    // Not writable around the function.
    const direct = await berit.client.from('accounts').update({ in_suggestions: true }).eq('id', berit.id)
    expect(direct.error).not.toBeNull()

    expect(await hers.setInSuggestions(true)).toEqual({ data: true, error: null })
    expect((await idas.suggestions()).data![0]!.memberId).toBe(berit.id)
  })

  it('drops a kind of reason it does not know rather than showing it wrong', () => {
    expect(
      toReasons([{ kind: 'book', title: 'Emma', author: null }, { kind: 'zodiac', sign: 'Waage' }, null, 'x']),
    ).toEqual([{ kind: 'book', title: 'Emma', author: null }])
    expect(toReasons(null)).toEqual([])
  })

  it('knows which reasons are about one book (for its cover)', () => {
    const book = (r: Reason) => reasonBook(r)
    expect(book({ kind: 'book', title: 'Emma', author: 'Jane Austen' })).toEqual({ title: 'Emma', author: 'Jane Austen' })
    expect(book({ kind: 'dislike', title: 'Ulysses' })).toEqual({ title: 'Ulysses', author: null })
    expect(book({ kind: 'spark', title: 'Fourth Wing', loves: 'her' })).toEqual({ title: 'Fourth Wing', author: null })
    expect(book({ kind: 'weekend', names: ['Volume 5'], volumes: [5] })).toBeNull()
  })
})
