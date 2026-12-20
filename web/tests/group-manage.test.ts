import { describe, expect, it } from 'vitest'
import {
  GROUP_MAX_MEMBERS,
  GROUP_PUBLIC_MAX_MEMBERS,
  groupCap,
  hasActions,
  memberActions,
  pickableMembers,
  roomLeft,
  titleValid,
  toPickable,
  type AddableMemberRow,
  type Pickable,
} from '@/data/groupManage'
import type { GroupInfo, GroupMember } from '@/data/groups'

/**
 * The client's rules before it asks the database (data/groupManage.ts, docs/plans/groups.md D3–D5, D13): who the picker offers
 * and which entries a member's row gives an admin. The database decides again (pgTAP `chat_groups_*`); these keep the sheet from
 * offering what would be refused.
 */

const row = (over: Partial<AddableMemberRow> & { id: string; name: string }): AddableMemberRow => ({
  avatar_path: null,
  updated_at: '2027-05-03T10:00:00Z',
  ...over,
})
const avatar = (path: string) => `https://a.test/${path}`
const pickable = (over: Partial<AddableMemberRow> & { id: string; name: string }): Pickable => toPickable(row(over), avatar)

describe('the picker lists everyone she may add', () => {
  it('maps an `addable_members()` row, turning its picture path into a URL', () => {
    expect(pickable({ id: 'b', name: 'Berit Brandt', avatar_path: 'berit/a.jpg' })).toEqual({
      id: 'b',
      name: 'Berit Brandt',
      avatarUrl: 'https://a.test/berit/a.jpg',
    })
    expect(pickable({ id: 'c', name: 'Clara Keller' })).toEqual({ id: 'c', name: 'Clara Keller', avatarUrl: null })
  })

  it('lists the rows by name, without the members already in the group and without repeats', () => {
    const rows = [
      pickable({ id: 'c', name: 'Clara Keller' }),
      pickable({ id: 'b', name: 'Berit Brandt' }),
      pickable({ id: 'b', name: 'Berit Brandt' }),
    ]
    expect(pickableMembers(rows).map((p) => p.id)).toEqual(['b', 'c'])
    expect(pickableMembers(rows, new Set(['c'])).map((p) => p.id)).toEqual(['b'])
    expect(pickableMembers([...rows, pickable({ id: 'a', name: 'Anna Albers' })], new Set(['c'])).map((p) => p.id)).toEqual(['a', 'b'])
  })

  it('knows the cap of a private (30) and a public (200) group and the room it has left (D4)', () => {
    expect(groupCap()).toBe(30)
    expect(groupCap('private')).toBe(GROUP_MAX_MEMBERS)
    expect(groupCap('public')).toBe(GROUP_PUBLIC_MAX_MEMBERS)
    expect(GROUP_PUBLIC_MAX_MEMBERS).toBe(200)
    expect(roomLeft(3)).toBe(27)
    expect(roomLeft(30)).toBe(0)
    expect(roomLeft(31)).toBe(0)
    expect(roomLeft(3, 'public')).toBe(197)
    expect(roomLeft(200, 'public')).toBe(0)
    expect(roomLeft(201, 'public')).toBe(0)
  })

  it('knows what a name may be (1–60)', () => {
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
