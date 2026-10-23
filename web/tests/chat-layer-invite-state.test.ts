import { describe, expect, it } from 'vitest'
import { inviteState, type InviteInput } from '#layers/chat/app/utils/inviteState'

/**
 * What a call's group chat shows (layers/chat/app/utils/inviteState.ts, docs/plans/groups.md, § UI's table) in plain Node:
 * every state, from the same inputs the database's `feed_book` gives.
 */

const base: InviteInput = { isAuthor: false, joined: true, joinerCount: 3, group: { exists: true, open: true }, membership: null }
const state = (over: Partial<InviteInput>, group?: Partial<InviteInput['group']>) =>
  inviteState({ ...base, ...over, group: { ...base.group, ...group } })

describe('a member of the call', () => {
  it('has no chat button before „Ich bin dabei“ (D15), with a group or without', () => {
    expect(state({ joined: false })).toBe('none')
    expect(state({ joined: false, joinerCount: 0 }, { exists: false, open: false })).toBe('none')
  })

  it('has none while no group exists', () => {
    expect(state({}, { exists: false, open: false })).toBe('none')
  })

  it('is invited once there is an open group and she is not in', () => {
    expect(state({})).toBe('invited')
    expect(state({ membership: 'left' })).toBe('invited')
  })

  it('is in once she joined', () => {
    expect(state({ membership: 'active' })).toBe('in')
    // The door closed behind her: she is still in.
    expect(state({ membership: 'active' }, { open: false })).toBe('in')
  })

  it('reads the closed line when the author closed the door (D17)', () => {
    expect(state({}, { open: false })).toBe('closed')
    expect(state({ membership: 'left' }, { open: false })).toBe('closed')
  })

  it('has nothing when an admin removed her', () => {
    expect(state({ membership: 'removed' })).toBe('removed')
    expect(state({ membership: 'removed' }, { open: false })).toBe('removed')
  })
})

describe('the author', () => {
  const author = { isAuthor: true, joined: false }
  const none = { exists: false, open: false }

  it('waits while nobody is dabei, without a button', () => {
    expect(state({ ...author, joinerCount: 0 }, none)).toBe('authorWaiting')
  })

  it('may create the group once somebody is dabei', () => {
    expect(state({ ...author, joinerCount: 1 }, none)).toBe('authorCanCreate')
  })

  it('opens it once it exists, also after she closed the door', () => {
    expect(state({ ...author, membership: 'active' })).toBe('authorOpen')
    expect(state({ ...author, membership: 'active' }, { open: false })).toBe('authorOpen')
  })

  it('comes back to it after she left, even when it takes nobody new', () => {
    expect(state({ ...author, membership: 'left' })).toBe('invited')
    expect(state({ ...author, membership: null }, { open: false })).toBe('invited')
  })

  it('is told nothing when an admin removed her', () => {
    expect(state({ ...author, membership: 'removed' })).toBe('removed')
  })
})
