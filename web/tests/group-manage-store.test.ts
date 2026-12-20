import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createGroups } from '@/data/groups'
import { groupCap, pickableMembers, roomLeft } from '@/data/groupManage'
import { createInbox } from '@/data/inbox'
import { createSafety } from '@/data/safety'
import { useChatStore } from '@/stores/chat'
import { useGroupNewStore } from '@/stores/groupNew'
import { useInboxStore } from '@/stores/inbox'
import { useSessionStore } from '@/stores/session'
import { connectMembers, makeGroup } from './support/conversation'
import { completeMember, signUpMember, type Member } from './support/member'
import { closeApp, launchApp, newDevice } from './support/nuxt'
import { sql } from './support/stack'

/**
 * „Neue Gruppe“ and the info sheet's management (docs/plans/groups.md, G4), through the stores against the stack: the create flow
 * (step gates, the picker's list from `addable_members()`, idempotent on its client id, the database's refusal as a sentence) and
 * the management calls (rename, add, remove, roles, the last admin stays). Who may is pgTAP's (`chat_groups_*`).
 */

async function member(name: string): Promise<Member> {
  const m = await signUpMember(name)
  await completeMember(m)
  return m
}

function launchAs(who: Member, backend: SupabaseClient = who.client) {
  launchApp(newDevice(), { backend })
  Object.assign(window, { setInterval, clearInterval })
  useSessionStore().user = { id: who.id } as never
  return { chat: useChatStore(), inbox: useInboxStore(), flow: useGroupNewStore() }
}

/** Waits until the sheet's list has answered (loaded or failed). */
async function settled(flow: ReturnType<typeof useGroupNewStore>) {
  await vi.waitFor(() => expect(flow.optionsLoading).toBe(false))
}

describe('the create flow', () => {
  afterEach(() => closeApp())

  it('offers everyone she may add, waits for two, then names the group and returns its address', async () => {
    const [ida, berit, clara, dora] = [await member('Ida Neu'), await member('Berit Neu'), await member('Clara Neu'), await member('Dora Neu')]
    await connectMembers(ida, berit)
    await connectMembers(ida, clara)
    const { flow } = launchAs(ida)
    flow.show()
    expect(flow.optionsLoading).toBe(true)
    await settled(flow)
    expect(flow.optionsError).toBeNull()
    const ids = flow.options.map((o) => o.id)
    expect(ids).toEqual(expect.arrayContaining([berit.id, clara.id, dora.id]))
    expect(ids).not.toContain(ida.id)

    expect(flow.canCreate).toBe(false)
    flow.picked = [berit.id]
    expect(flow.canCreate).toBe(false)
    flow.title = 'Krimi-Runde'
    expect(flow.canCreate).toBe(false)
    flow.picked = [berit.id, clara.id]
    expect(flow.canCreate).toBe(true)
    flow.title = '   '
    expect(flow.canCreate).toBe(false)
    flow.title = 'x'.repeat(61)
    expect(flow.canCreate).toBe(false)
    flow.title = ' Krimi-Runde '
    expect(flow.canCreate).toBe(true)
    flow.picked = Array.from({ length: 30 }, () => randomUUID())
    expect(flow.canCreate).toBe(false)
    flow.picked = [berit.id, clara.id]
    expect(flow.canCreate).toBe(true)

    const id = await flow.create()
    expect(id).toMatch(/^[0-9a-f-]{36}$/)
    expect(flow.open).toBe(false)
    const rows = (await createInbox(berit.client).inbox()).data!.conversations
    expect(rows.find((r) => r.conversationId === id)).toMatchObject({ kind: 'group', name: 'Krimi-Runde' })
  })

  it('leaves out hidden, banned, blocked and unfinished members', async () => {
    const [ida, visible, hidden, banned, blocked] = [
      await member('Ida Sicht'),
      await member('Stefan Sichtbar'),
      await member('Hanna Verborgen'),
      await member('Berta Gesperrt'),
      await member('Bea Blockiert'),
    ]
    const unfinished = await signUpMember('Ulla Unfertig')
    await sql(`update public.accounts set role = 'admin', hidden = true where id = $1`, [hidden.id])
    await sql('update public.accounts set banned_at = now() where id = $1', [banned.id])
    expect(await createSafety(ida.client).block(blocked.id)).toEqual({ error: null })
    const { flow } = launchAs(ida)
    flow.show()
    await settled(flow)
    expect(flow.optionsError).toBeNull()
    const ids = flow.options.map((o) => o.id)
    expect(ids).toContain(visible.id)
    for (const excluded of [ida, hidden, banned, blocked, unfinished]) expect(ids).not.toContain(excluded.id)
  })

  it('shows loading, keeps an error with a retry, and reads the list again on reload', async () => {
    const [ida, berit] = [await member('Ida Fehler'), await member('Berit Fehler')]
    let failNext = true
    const flaky = new Proxy(ida.client, {
      get(target, prop, receiver) {
        if (prop === 'rpc') {
          return (name: string, args?: unknown) => {
            if (name === 'addable_members' && failNext) {
              failNext = false
              return Promise.resolve({ data: null, error: { message: 'addable_failed', code: 'XX000' }, count: null, status: 500, statusText: 'error' })
            }
            return (target.rpc as unknown as (n: string, a?: unknown) => unknown)(name, args)
          }
        }
        return Reflect.get(target, prop, receiver)
      },
    }) as SupabaseClient
    const { flow } = launchAs(ida, flaky)
    flow.show()
    expect(flow.optionsLoading).toBe(true)
    await settled(flow)
    expect(typeof flow.optionsError).toBe('string')
    expect(flow.options).toEqual([])

    flow.reload()
    await settled(flow)
    expect(flow.optionsError).toBeNull()
    expect(flow.options.map((o) => o.id)).toContain(berit.id)
  })

  it('adds a visible stranger and a retry meets no second group', async () => {
    const [ida, berit, clara, stranger] = [await member('Ida Fremd'), await member('Berit Fremd'), await member('Clara Fremd'), await member('Stefan Fremd')]
    await connectMembers(ida, berit)
    await connectMembers(ida, clara)
    const { flow, chat } = launchAs(ida)
    flow.show()
    await settled(flow)
    expect(flow.options.map((o) => o.id)).toContain(stranger.id)
    flow.picked = [berit.id, stranger.id]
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

  it('lets an Orga admin whose profile is hidden list, create with and add a visible member', async () => {
    const [owner, berit, clara, dora] = [
      await member('Orga Sicht'),
      await member('Berit Sicht'),
      await member('Clara Sicht'),
      await member('Dora Sicht'),
    ]
    await sql("update public.accounts set role = 'admin', hidden = true where id = $1", [owner.id])
    const { flow, chat } = launchAs(owner)
    flow.show()
    await settled(flow)
    expect(flow.optionsError).toBeNull()
    expect(flow.options.map((o) => o.id)).toEqual(expect.arrayContaining([berit.id, clara.id]))

    flow.picked = [berit.id, clara.id]
    flow.title = 'Orga-Runde'
    const group = await flow.create()
    expect(group).toMatch(/^[0-9a-f-]{36}$/)
    expect(flow.error).toBeNull()

    await chat.open(group!)
    expect(await chat.addGroupMembers(group!, [dora.id])).toBeNull()
    expect(chat.groupOf(group!)?.members.map((m) => m.id)).toContain(dora.id)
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

  it('offers everyone she may add who is not already in the group, a visible stranger included, within the room left', async () => {
    const { ida, dora, group } = await scene()
    const stranger = await member('Stefan Hinzu')
    const { chat } = launchAs(ida)
    await chat.open(group)
    const info = chat.groupOf(group)!
    const result = await createGroups(ida.client).addableMembers()
    expect(result.error).toBeNull()
    const options = pickableMembers(result.data!, new Set(info.members.map((m) => m.id)))
    const ids = options.map((o) => o.id)
    expect(ids).toContain(dora.id)
    expect(ids).toContain(stranger.id)
    for (const m of info.members) expect(ids).not.toContain(m.id)

    expect(groupCap()).toBe(30)
    expect(roomLeft(info.memberCount)).toBe(27)
    expect(await chat.addGroupMembers(group, [stranger.id])).toBeNull()
    expect(chat.groupOf(group)?.members.map((m) => m.id)).toContain(stranger.id)
    expect(roomLeft(chat.groupOf(group)!.memberCount)).toBe(26)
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
