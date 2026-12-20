import { afterEach, describe, expect, it } from 'vitest'
import { recentConnectionIds, suggestionOptions, type Pickable, type SuggestionConversation } from '@/data/groupManage'
import { useCommunityNewStore } from '@/stores/communityNew'
import { useGroupNewStore } from '@/stores/groupNew'
import { useInboxStore } from '@/stores/inbox'
import { closeApp, launchApp, newDevice } from './support/nuxt'

/**
 * The creation sheets' suggestion rule (idea B · Suche zuerst): the three empty-query suggestions come from her recent
 * 1:1 inbox rows (hidden, departed and pending excluded), most recent first, then fill by name from the addable
 * options; picked people are left out. Pure rules plus both stores' computed `suggestions`.
 */

const person = (id: string, name: string): Pickable => ({ id, name, avatarUrl: null })
const options = [
  person('m', 'Mira Klein'),
  person('g', 'Greta Hahn'),
  person('a', 'Anna Berger'),
  person('c', 'Clara Weber'),
  person('d', 'Dora Winter'),
]

const direct = (memberId: string | null, name: string, at: string | null, over: Partial<SuggestionConversation> = {}): SuggestionConversation => ({
  kind: 'direct',
  memberId,
  name,
  lastMessage: at ? { at } : null,
  ...over,
})

describe('recent 1:1 connection ids', () => {
  it('keeps only visible direct rows, most recent first, once each', () => {
    const rows: SuggestionConversation[] = [
      direct('a', 'Anna Berger', '2027-05-03T10:00:00Z'),
      direct('g', 'Greta Hahn', '2027-05-05T10:00:00Z'),
      direct('c', 'Clara Weber', '2027-05-04T10:00:00Z'),
      direct('h', 'Hidden', '2027-05-09T10:00:00Z', { hidden: true }),
      direct('d', 'Departed', '2027-05-09T10:00:00Z', { departed: true }),
      direct('p', 'Pending', '2027-05-09T10:00:00Z', { pending: true }),
      direct(null, 'Gone', '2027-05-09T10:00:00Z'),
      direct('g', 'Greta Hahn', '2027-05-01T10:00:00Z'),
      { kind: 'group', name: 'Krimi-Runde', lastMessage: { at: '2027-05-09T10:00:00Z' } },
      direct('n', 'No message', null),
    ]
    expect(recentConnectionIds(rows)).toEqual(['g', 'c', 'a', 'n'])
  })
})

describe('the picker suggestions', () => {
  it('takes three recent connections first, leaves picked ones out and fills the rest by name', () => {
    expect(suggestionOptions(['g', 'a'], options, []).map((p) => p.id)).toEqual(['g', 'a', 'c'])
    expect(suggestionOptions(['g', 'a'], options, ['g']).map((p) => p.id)).toEqual(['a', 'c', 'd'])
    expect(suggestionOptions(['g', 'a', 'c', 'd'], options, []).map((p) => p.id)).toEqual(['g', 'a', 'c'])
    expect(suggestionOptions([], options, []).map((p) => p.id)).toEqual(['a', 'c', 'd'])
    expect(suggestionOptions([], [options[0]!, options[1]!], []).map((p) => p.id)).toEqual(['g', 'm'])
  })
})

describe('both creation stores derive suggestions from the inbox and addable options', () => {
  afterEach(() => closeApp())

  it('offers recent visible 1:1 connections that are addable, most recent first', () => {
    launchApp(newDevice())
    const inbox = useInboxStore()
    inbox.conversations = [
      direct('a', 'Anna Berger', '2027-05-03T10:00:00Z'),
      direct('g', 'Greta Hahn', '2027-05-05T10:00:00Z'),
      direct('c', 'Clara Weber', '2027-05-04T10:00:00Z'),
      direct('h', 'Hidden', '2027-05-09T10:00:00Z', { hidden: true }),
      direct('d', 'Departed', '2027-05-09T10:00:00Z', { departed: true }),
      direct('p', 'Pending', '2027-05-09T10:00:00Z', { pending: true }),
      direct('x', 'Stranger', '2027-05-09T10:00:00Z'),
    ] as never
    const group = useGroupNewStore()
    const community = useCommunityNewStore()
    group.options = options
    community.options = options

    expect(group.suggestions).toEqual(['g', 'c', 'a'])
    expect(community.suggestions).toEqual(['g', 'c', 'a'])

    group.options = []
    expect(group.suggestions).toEqual([])
  })
})
