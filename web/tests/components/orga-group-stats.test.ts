import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import OrgaGroupStats from '~/components/orga/GroupStats.vue'
import type { GroupStats } from '~/data/admin'

/** The Orga overview's tiles for groups, communities and buddy reads (components/orga/GroupStats.vue): seven numbers, labelled, nothing to open. */
const stats: GroupStats = {
  groups: 12,
  groupsLast30Days: 3,
  buddyReadsStarted: 7,
  buddyReadsFinished: 2,
  communities: 4,
  communitiesLast30Days: 1,
  communityMembers: 19,
}

describe('the group tiles', () => {
  it('shows the seven numbers under their labels', () => {
    const tiles = mount(OrgaGroupStats, { props: { stats } })
    const cell = (key: string) => tiles.get(`[data-testid="orga.groupStat.${key}"]`).text()
    expect(cell('groups')).toBe('Gruppen angelegt12')
    expect(cell('last30')).toBe('Neu in 30 Tagen3')
    expect(cell('started')).toBe('Buddy-Reads gestartet7')
    expect(cell('finished')).toBe('Buddy-Reads beendet2')
    expect(cell('communities')).toBe('Communities4')
    expect(cell('communitiesLast30')).toBe('Communities (30 Tage)1')
    expect(cell('communityMembers')).toBe('Mitglieder in Communities19')
    expect(tiles.findAll('[data-testid="orga.groupStatValue"]').map((n) => n.text())).toEqual(['12', '3', '7', '2', '4', '1', '19'])
  })

  it('says the numbers are of the groups that exist, and links nowhere', () => {
    const tiles = mount(OrgaGroupStats, { props: { stats } })
    expect(tiles.text()).toContain('Bestehende Gruppen')
    expect(tiles.find('a').exists()).toBe(false)
  })

  it('shows zeros as zeros', () => {
    const tiles = mount(OrgaGroupStats, {
      props: { stats: { groups: 0, groupsLast30Days: 0, buddyReadsStarted: 0, buddyReadsFinished: 0, communities: 0, communitiesLast30Days: 0, communityMembers: 0 } },
    })
    expect(tiles.findAll('[data-testid="orga.groupStatValue"]').map((n) => n.text())).toEqual(['0', '0', '0', '0', '0', '0', '0'])
  })
})
