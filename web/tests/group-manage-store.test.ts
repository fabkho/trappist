import { afterEach, describe, expect, it } from 'vitest'
import { createInbox } from '@/data/inbox'
import { useChatStore } from '@/stores/chat'
import { useGroupNewStore } from '@/stores/groupNew'
import { useInboxStore } from '@/stores/inbox'
import { useSessionStore } from '@/stores/session'
import { connectMembers, makeGroup } from './support/conversation'
import { completeMember, signUpMember, type Member } from './support/member'
import { closeApp, launchApp, newDevice } from './support/nuxt'

/**
 * „Neue Gruppe“ and the info sheet's management (docs/plans/groups.md, G4), through the stores against the stack: the create flow
 * (step gates, the picker's list from the inbox rows, idempotent on its client id, the database's refusal as a sentence) and the
 * management calls (rename, add, remove, roles, the last admin stays). Who may is pgTAP's (`chat_groups_*`).
 */

async function member(name: string): Promise<Member> {
  const m = await signUpMember(name)
  await completeMember(m)
  return m
}

function launchAs(who: Member) {
  launchApp(newDevice(), { backend: who.client })
  Object.assign(window, { setInterval, clearInterval })
  useSessionStore().user = { id: who.id } as never
  return { chat: useChatStore(), inbox: useInboxStore(), flow: useGroupNewStore() }
}

describe('the create flow', () => {
  afterEach(() => closeApp())

  it('offers her connections from the inbox, waits for two, then names the group and returns its address', async () => {
    const [ida, berit, clara, dora] = [await member('Ida Neu'), await member('Berit Neu'), await member('Clara Neu'), await member('Dora Neu')]
    await connectMembers(ida, berit)
    await connectMembers(ida, clara)
    const { flow, inbox } = launchAs(ida)
    await inbox.load()
    flow.show()
    expect(flow.step).toBe('who')
    expect(flow.options.map((o) => o.name)).toEqual(['Berit Neu', 'Clara Neu'])
    expect(flow.options.some((o) => o.id === dora.id)).toBe(false)

    flow.picked = [berit.id]
    expect(flow.canContinue).toBe(false)
    expect(flow.next()).toBe(false)
    expect(flow.step).toBe('who')
    flow.picked = [berit.id, clara.id]
    expect(flow.next()).toBe(true)
    expect(flow.step).toBe('name')

    expect(flow.canCreate).toBe(false)
    flow.title = '   '
    expect(flow.canCreate).toBe(false)
    flow.back()
    expect(flow.picked).toEqual([berit.id, clara.id])
    flow.next()
    flow.title = ' Krimi-Runde '
    expect(flow.canCreate).toBe(true)

    const id = await flow.create()
    expect(id).toMatch(/^[0-9a-f-]{36}$/)
    expect(flow.open).toBe(false)
    const rows = (await createInbox(berit.client).inbox()).data!.conversations
    expect(rows.find((r) => r.conversationId === id)).toMatchObject({ kind: 'group', name: 'Krimi-Runde' })
  })

  it('adds a visible stranger and a retry meets no second group', async () => {
    const [ida, berit, clara, stranger] = [await member('Ida Fremd'), await member('Berit Fremd'), await member('Clara Fremd'), await member('Stefan Fremd')]
    await connectMembers(ida, berit)
    await connectMembers(ida, clara)
    const { flow, chat } = launchAs(ida)
    flow.show()
    flow.picked = [berit.id, stranger.id]
    flow.next()
    flow.title = 'Fremde'
    const first = await flow.create()
    expect(first).toMatch(/^[0-9a-f-]{36}$/)
    expect(flow.error).toBeNull()
    expect(flow.open).toBe(false)
    expect(flow.busy).toBe(false)
    expect(await chat.loadGroup(first!)).toBeNull()
    expect(chat.groupOf(first!)?.members.map((m) => m.id).sort()).toEqual([ida.id, berit.id, stranger.id].sort())

    // The same opening, the same client id: a lost answer asked again finds the same group.
    flow.open = true
    flow.picked = [berit.id, clara.id]
    flow.title = 'Fremde'
    const again = await flow.create()
    expect(again).toBe(first)
  })
})

describe('managing a group through the chat store', () => {
  afterEach(() => closeApp())

  async function scene() {
    const [ida, berit, clara, dora] = [await member('Ida Admin'), await member('Berit Admin'), await member('Clara Admin'), await member('Dora Admin')]
    await connectMembers(ida, berit)
    await connectMembers(ida, clara)
    await connectMembers(ida, dora)
    const group = await makeGroup(ida, [berit, clara], 'Verwaltung')
    return { ida, berit, clara, dora, group }
  }

  it('renames, adds, makes admin, takes the role back, removes: the info reads what the database has', async () => {
    const { ida, berit, clara, dora, group } = await scene()
    const { chat } = launchAs(ida)
    await chat.open(group)
    expect(chat.group?.canManage).toBe(true)

    expect(await chat.renameGroup(group, '  Neuer Name ')).toBeNull()
    expect(chat.groupOf(group)?.name).toBe('Neuer Name')

    expect(await chat.addGroupMembers(group, [dora.id])).toBeNull()
    expect(chat.groupOf(group)?.members.map((m) => m.id)).toContain(dora.id)

    expect(await chat.setGroupAdmin(group, berit.id, true)).toBeNull()
    expect(chat.groupOf(group)?.members.find((m) => m.id === berit.id)?.role).toBe('admin')
    expect(await chat.setGroupAdmin(group, berit.id, false)).toBeNull()
    expect(chat.groupOf(group)?.members.find((m) => m.id === berit.id)?.role).toBe('member')

    expect(await chat.removeGroupMember(group, clara.id)).toBeNull()
    expect(chat.groupOf(group)?.members.map((m) => m.id)).not.toContain(clara.id)
    expect(chat.groupOf(group)?.memberCount).toBe(3)
  })

  it('refuses what the rules refuse, in their sentences: the last admin, herself, a member\'s own try', async () => {
    const { ida, berit, clara, group } = await scene()
    const stranger = await member('Stefan Admin')
    const { chat } = launchAs(ida)
    await chat.open(group)
    expect(await chat.setGroupAdmin(group, ida.id, false)).toBe('Die Gruppe braucht mindestens einen Admin.')
    expect(await chat.removeGroupMember(group, ida.id)).toBe('Dich selbst nimmst du über „Gruppe verlassen“ heraus.')
    expect(await chat.addGroupMembers(group, [stranger.id])).toBeNull()
    expect(chat.groupOf(group)?.members.map((m) => m.id)).toContain(stranger.id)
    expect(chat.groupOf(group)?.members.find((m) => m.id === ida.id)?.role).toBe('admin')
    closeApp()

    const asMember = launchAs(berit).chat
    await asMember.open(group)
    expect(asMember.group?.canManage).toBe(false)
    expect(await asMember.renameGroup(group, 'Meins')).toBe('Das dürfen nur Admins.')
    expect(await asMember.removeGroupMember(group, clara.id)).toBe('Das dürfen nur Admins.')
    expect(await asMember.setGroupAdmin(group, berit.id, true)).toBe('Das dürfen nur Admins.')
  })

  it('lets an admin step down while another stays, and then the other is the last', async () => {
    const { ida, berit, group } = await scene()
    const { chat } = launchAs(ida)
    await chat.open(group)
    expect(await chat.setGroupAdmin(group, berit.id, true)).toBeNull()
    expect(await chat.setGroupAdmin(group, ida.id, false)).toBeNull()
    expect(chat.groupOf(group)?.role).toBe('member')
    expect(chat.groupOf(group)?.canManage).toBe(false)
    closeApp()
    const { chat: hers } = launchAs(berit)
    await hers.open(group)
    expect(await hers.setGroupAdmin(group, berit.id, false)).toBe('Die Gruppe braucht mindestens einen Admin.')
  })
})
