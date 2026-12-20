import { describe, expect, it } from 'vitest'
import {
  byPinnedLatest,
  filterChats,
  foldText,
  pinAction,
  removeFromSelection,
  toggleSelection,
  type ChatFilterRow,
  type ChatSelectionRow,
} from '@/data/chatListPure'

describe('foldText', () => {
  it('lowercases, strips umlauts and accents, collapses whitespace and trims', () => {
    expect(foldText('  Müller   Bäckerei  ')).toBe('muller backerei')
    expect(foldText('Éléonore')).toBe('eleonore')
    expect(foldText('\tHello\n\nWorld  ')).toBe('hello world')
  })
})

describe('filterChats', () => {
  const rows: ChatFilterRow[] = [
    { name: 'Anna Müller', lastMessage: { preview: 'Bis morgen!' } },
    { name: 'Bea', lastMessage: { preview: 'Treffen am Café' } },
    { name: 'Cora', lastMessage: null },
    { name: 'Hidden Heidi', lastMessage: { preview: 'secret preview' } },
  ]

  it('matches the name case- and accent-folded', () => {
    expect(filterChats(rows, 'muller').map((r) => r.name)).toEqual(['Anna Müller'])
    expect(filterChats(rows, 'ANNA').map((r) => r.name)).toEqual(['Anna Müller'])
  })

  it('matches the last message preview', () => {
    expect(filterChats(rows, 'cafe').map((r) => r.name)).toEqual(['Bea'])
    expect(filterChats(rows, 'preview').map((r) => r.name)).toEqual(['Hidden Heidi'])
  })

  it('returns all rows in input order for an empty or blank query', () => {
    const all = filterChats(rows, '   \t\n ')
    expect(all).toEqual(rows)
    expect(all).not.toBe(rows)
    expect(filterChats(rows, '').map((r) => r.name)).toEqual(rows.map((r) => r.name))
  })

  it('returns an empty list when nothing matches', () => {
    expect(filterChats(rows, 'zzz')).toEqual([])
  })

  it('treats a hidden row like any other and preserves row order', () => {
    // Rows with a matching preview across names keep the input order.
    const hits = filterChats(rows, 'e')
    expect(hits.map((r) => r.name)).toEqual(['Anna Müller', 'Bea', 'Hidden Heidi'])
  })

  it('handles rows with no last message', () => {
    expect(filterChats(rows, 'cora').map((r) => r.name)).toEqual(['Cora'])
  })

  it('ranks "Ing" with Inga first, then …ing names, fuzzy names, and preview matches last', () => {
    const friends: ChatFilterRow[] = [
      { name: 'Sophie Neuling' },
      { name: 'Hanna Finke' },
      { name: 'Lisa-Sophie Schwinge' },
      { name: 'Maria Döring' },
      { name: 'Eva Pommerening' },
      { name: 'Verena Heuer' },
      { name: 'Mara', lastMessage: { preview: 'Schöne Dinge' } },
      { name: 'Inga Angenent' },
    ]
    expect(filterChats(friends, 'Ing').map((r) => r.name)).toEqual([
      'Inga Angenent',
      'Sophie Neuling',
      'Lisa-Sophie Schwinge',
      'Maria Döring',
      'Eva Pommerening',
      'Hanna Finke',
      'Mara',
    ])
  })

  it('ranks exact > prefix > word start > substring > fuzzy name > preview, stable within a tier', () => {
    const ranked: ChatFilterRow[] = [
      { name: 'Lena', lastMessage: { preview: 'Mara kommt mit' } },
      { name: 'Mare' },
      { name: 'Tamara' },
      { name: 'Anna Mara' },
      { name: 'Mara Müller' },
      { name: 'Mara' },
    ]
    expect(filterChats(ranked, 'mara').map((r) => r.name)).toEqual([
      'Mara',
      'Mara Müller',
      'Anna Mara',
      'Tamara',
      'Mare',
      'Lena',
    ])
  })

  it('folds accents and case for exact, substring and fuzzy matches', () => {
    expect(filterChats(rows, 'doring')).toEqual([])
    expect(filterChats([{ name: 'Maria Döring' }], 'doring').map((r) => r.name)).toEqual(['Maria Döring'])
    expect(filterChats([{ name: 'Maria Döring' }], 'DÖRING').map((r) => r.name)).toEqual(['Maria Döring'])
    expect(filterChats(rows, 'MULLR').map((r) => r.name)).toEqual(['Anna Müller'])
    expect(filterChats([{ name: 'Inga Angenent' }], 'ING').map((r) => r.name)).toEqual(['Inga Angenent'])
  })

  it('finds hidden direct rows and ranks group/community names the same way', () => {
    const hidden = { name: 'Kilian Kroll', hidden: true, lastMessage: null }
    expect(filterChats([...rows, hidden], 'kroll').map((r) => r.name)).toEqual(['Kilian Kroll'])

    const groups: ChatFilterRow[] = [
      { name: 'Lieblingskrimi' },
      { name: 'Mega Krimi' },
      { name: 'Krimi zu zweit' },
      { name: 'Krimi' },
    ]
    expect(filterChats(groups, 'krimi').map((r) => r.name)).toEqual([
      'Krimi',
      'Krimi zu zweit',
      'Mega Krimi',
      'Lieblingskrimi',
    ])
  })

  it('keeps single-character queries as substrings and does not fuzzy-match unrelated short queries', () => {
    expect(filterChats(rows, 'z')).toEqual([])
    expect(filterChats(rows, 'xyz')).toEqual([])
    expect(filterChats(rows, 'qq')).toEqual([])
  })
})

describe('byPinnedLatest', () => {
  const row = (name: string, pinned: boolean, at?: string): ChatSelectionRow => ({
    name,
    pinned,
    lastMessage: at ? { at } : null,
  })
  const order = (list: ChatSelectionRow[]) => [...list].sort(byPinnedLatest).map((r) => r.name)

  it('puts pinned rows above unpinned regardless of time', () => {
    expect(
      order([
        row('Unpinned new', false, '2027-04-27T12:00:00.000000+00:00'),
        row('Pinned old', true, '2027-04-27T08:00:00.000000+00:00'),
      ]),
    ).toEqual(['Pinned old', 'Unpinned new'])
  })

  it('orders two pinned rows by latest message', () => {
    expect(
      order([
        row('Pinned older', true, '2027-04-27T10:00:00.000000+00:00'),
        row('Pinned newer', true, '2027-04-27T12:00:00.000000+00:00'),
      ]),
    ).toEqual(['Pinned newer', 'Pinned older'])
  })

  it('orders two unpinned rows by latest message', () => {
    expect(
      order([
        row('Older', false, '2027-04-27T10:00:00.000000+00:00'),
        row('Newer', false, '2027-04-27T12:00:00.000000+00:00'),
      ]),
    ).toEqual(['Newer', 'Older'])
  })

  it('stands rows with no last message below those with one, by name', () => {
    expect(
      order([
        row('Zoe', false),
        row('Anna', false),
        row('Bea', false, '2027-04-27T12:00:00.000000+00:00'),
      ]),
    ).toEqual(['Bea', 'Anna', 'Zoe'])
  })

  it('keeps the input order for rows of the same moment', () => {
    const at = '2027-04-27T12:00:00.000000+00:00'
    expect(order([row('Cora', false, at), row('Anna', false, at), row('Bea', false, at)])).toEqual([
      'Cora',
      'Anna',
      'Bea',
    ])
  })
})

describe('selection helpers', () => {
  it('toggles an id on and off, preserving order', () => {
    expect(toggleSelection(['a', 'b'], 'c')).toEqual(['a', 'b', 'c'])
    expect(toggleSelection(['a', 'b', 'c'], 'b')).toEqual(['a', 'c'])
    expect(toggleSelection([], 'a')).toEqual(['a'])
  })

  it('removes a set of ids from the selection, preserving order', () => {
    expect(removeFromSelection(['a', 'b', 'c', 'd'], ['b', 'd'])).toEqual(['a', 'c'])
    expect(removeFromSelection(['a', 'b'], ['x'])).toEqual(['a', 'b'])
    expect(removeFromSelection(['a'], [])).toEqual(['a'])
  })

  it('decides pin or unpin from the selection', () => {
    const pinned = { a: true, b: true, c: false }
    expect(pinAction(['a', 'b'], pinned)).toBe('unpin')
    expect(pinAction(['a', 'c'], pinned)).toBe('pin')
    expect(pinAction(['c'], pinned)).toBe('pin')
    expect(pinAction([], pinned)).toBe('pin')
  })
})
