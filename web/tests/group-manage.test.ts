import { describe, expect, it } from 'vitest'
import { GROUP_MAX_MEMBERS, hasActions, memberActions, pickableMembers, roomLeft, titleValid } from '@/data/groupManage'
import type { GroupInfo, GroupMember } from '@/data/groups'
import type { InboxConversation } from '@/data/inbox'

/**
 * The client's rules before it asks the database (data/groupManage.ts, docs/plans/groups.md D3–D5, D13): who the picker offers
 * and which entries a member's row gives an admin. The database decides again (pgTAP `chat_groups_*`); these keep the sheet from
 * offering what would be refused.
 */

const direct = (over: Partial<Extract<InboxConversation, { kind: 'direct' }>>): InboxConversation => ({
  kind: 'direct',
  conversationId: `c-${over.memberId ?? 'x'}`,
  memberId: 'm',
  name: 'Name',
  isHost: false,
  avatarUrl: null,
  departed: false,
  lastMessage: null,
  unread: 0,
  ...over,
})

describe('the picker lists her connections', () => {
  it('takes the 1:1 rows with a member behind them, by name, without a deleted account, the host or a group', () => {
    const rows: InboxConversation[] = [
      direct({ memberId: 'c', name: 'Clara Keller' }),
      direct({ memberId: 'b', name: 'Berit Brandt' }),
      direct({ memberId: null, name: 'Gelöschtes Mitglied', departed: true }),
      direct({ memberId: 'h', name: 'Hanna Host', isHost: true }),
      { kind: 'group', conversationId: 'g', name: 'Krimi', photoUrl: null, bookCover: null, faces: [], memberCount: 3, lastMessage: null, last: null, unread: 0, muted: false },
    ]
    expect(pickableMembers(rows).map((p) => p.id)).toEqual(['b', 'c'])
  })

  it('leaves out who is in the group already and lists nobody twice', () => {
    const rows = [direct({ memberId: 'b', name: 'Berit' }), direct({ memberId: 'b', name: 'Berit' }), direct({ memberId: 'c', name: 'Clara' })]
    expect(pickableMembers(rows, new Set(['c'])).map((p) => p.id)).toEqual(['b'])
  })

  it('knows the room a group has left (D4: 30 members) and what a name may be (1–60)', () => {
    expect(roomLeft(3)).toBe(GROUP_MAX_MEMBERS - 3)
    expect(roomLeft(30)).toBe(0)
    expect(roomLeft(31)).toBe(0)
    expect(titleValid('')).toBe(false)
    expect(titleValid('   ')).toBe(false)
    expect(titleValid(' Krimi-Runde ')).toBe(true)
    expect(titleValid('a'.repeat(60))).toBe(true)
    expect(titleValid('a'.repeat(61))).toBe(false)
  })
})

const member = (id: string, role: GroupMember['role']): GroupMember => ({ id, name: id, avatarUrl: null, role, joinedAt: '2027-05-01T10:00:00Z' })
const group = (canManage: boolean, members: GroupMember[]): Pick<GroupInfo, 'canManage' | 'members'> => ({ canManage, members })

describe('a member\'s row for an admin (D5)', () => {
  it('offers „Zum Admin machen“ and „Aus der Gruppe entfernen“ on a member', () => {
    const info = group(true, [member('ida', 'admin'), member('mira', 'member')])
    expect(memberActions(info, info.members[1]!, 'ida')).toEqual({ makeAdmin: true, removeAdmin: false, remove: true })
  })

  it('offers „Als Admin entfernen“ on another admin, who may be removed too', () => {
    const info = group(true, [member('ida', 'admin'), member('mira', 'admin')])
    expect(memberActions(info, info.members[1]!, 'ida')).toEqual({ makeAdmin: false, removeAdmin: true, remove: true })
  })

  it('offers „Als Admin entfernen“ on herself while another admin stays, and never „Aus der Gruppe entfernen“', () => {
    const info = group(true, [member('ida', 'admin'), member('mira', 'admin'), member('lena', 'member')])
    expect(memberActions(info, info.members[0]!, 'ida')).toEqual({ makeAdmin: false, removeAdmin: true, remove: false })
  })

  it('never offers „Als Admin entfernen“ on the last admin: herself alone has no entry at all', () => {
    const info = group(true, [member('ida', 'admin'), member('mira', 'member'), member('lena', 'member')])
    const own = memberActions(info, info.members[0]!, 'ida')
    expect(own).toEqual({ makeAdmin: false, removeAdmin: false, remove: false })
    expect(hasActions(own)).toBe(false)
  })

  it('counts the admins she can see: two admins, the one taken back is the other\'s turn to be last', () => {
    const info = group(true, [member('ida', 'admin'), member('mira', 'admin')])
    // Both may step down while the other stays; once one has, the other is the last (the sheet reads the group again).
    expect(memberActions(info, info.members[0]!, 'ida').removeAdmin).toBe(true)
    const after = group(true, [member('ida', 'member'), member('mira', 'admin')])
    expect(memberActions(after, after.members[1]!, 'ida').removeAdmin).toBe(false)
  })

  it('shows a plain member no admin entry on any row', () => {
    const info = group(false, [member('ida', 'admin'), member('mira', 'member'), member('lena', 'member')])
    for (const row of info.members) expect(hasActions(memberActions(info, row, 'mira'))).toBe(false)
  })
})
