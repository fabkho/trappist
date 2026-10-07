import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSafety, translateSafetyError } from '@/data/safety'
import { useInboxStore } from '@/stores/inbox'
import { useMapStore } from '@/stores/map'
import { useSafetyStore } from '@/stores/safety'
import { connectMembers } from './support/conversation'
import { completeMember, signUpMember, type Member } from './support/member'
import { closeApp, launchApp, newDevice } from './support/nuxt'
import { sql } from './support/stack'

/**
 * Blocking and reporting as the screens drive them (stores/safety.ts): a block
 * takes the member off the map and out of the inbox before the database has
 * answered, and a refusal puts everything back and asks again with the sentence;
 * a report needs a reason and is waited for. What the database refuses, and why,
 * is safety.test.ts and pgTAP.
 */

async function pair() {
  const [ida, berit] = [await signUpMember('Ida Blockt'), await signUpMember('Berit Geblockt')]
  for (const m of [ida, berit]) await completeMember(m)
  const conversation = await connectMembers(ida, berit)
  return { ida, berit, conversation }
}

/** `fn` refused the way a dropped connection refuses it; everything else is the real thing. */
function refuse(member: Member, fn: string, message = 'TypeError: Failed to fetch') {
  const real = member.client.rpc.bind(member.client)
  const refused = { data: null, error: { message, details: '', hint: '', code: '' } }
  vi.spyOn(member.client, 'rpc').mockImplementation(((name: string, args?: object) =>
    name === fn ? { then: (resolve: (v: typeof refused) => unknown) => resolve(refused) } : real(name, args as never)) as never)
}

async function opened(ida: Member) {
  launchApp(newDevice(), { backend: ida.client })
  const map = useMapStore()
  const inbox = useInboxStore()
  await Promise.all([map.open(ida.id), inbox.open(ida.id)])
  return { map, inbox, safety: useSafetyStore() }
}

const blocked = async (ida: Member, berit: Member) =>
  (await sql('select 1 from public.blocks where blocker_id = $1 and blocked_id = $2', [ida.id, berit.id])).length === 1

describe('a block', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    closeApp()
  })

  it('takes her off the map and out of the inbox at once, before the database answers', async () => {
    const { ida, berit, conversation } = await pair()
    const { map, inbox, safety } = await opened(ida)
    expect(map.members.some((m) => m.id === berit.id)).toBe(true)
    expect(inbox.conversations.some((c) => c.conversationId === conversation)).toBe(true)

    safety.start({ memberId: berit.id, name: 'Berit Geblockt', conversationId: conversation })
    safety.askBlock()
    expect(safety.step).toBe('confirm')
    const done = safety.block()
    // Nothing awaited yet: she is gone and the question is closed.
    expect(map.members.some((m) => m.id === berit.id)).toBe(false)
    expect(inbox.conversations.some((c) => c.conversationId === conversation)).toBe(false)
    expect(safety.step).toBe('closed')

    expect(await done).toBe(true)
    expect(await blocked(ida, berit)).toBe(true)
  })

  it('that the database refuses brings her back and asks again, with the sentence', async () => {
    const { ida, berit, conversation } = await pair()
    const { map, inbox, safety } = await opened(ida)

    refuse(ida, 'block_member')
    safety.start({ memberId: berit.id, name: 'Berit Geblockt', conversationId: conversation })
    safety.askBlock()
    const done = safety.block()
    expect(map.members.some((m) => m.id === berit.id)).toBe(false)

    expect(await done).toBe(false)
    expect(map.members.some((m) => m.id === berit.id)).toBe(true)
    expect(inbox.conversations.some((c) => c.conversationId === conversation)).toBe(true)
    expect(safety.step).toBe('confirm')
    expect(safety.error).toBe(translateSafetyError('TypeError: Failed to fetch'))
    expect(await blocked(ida, berit)).toBe(false)
  })
})

describe('a report', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    closeApp()
  })

  const reports = async (ida: Member, berit: Member) =>
    (await sql('select 1 from public.reports where reporter_id = $1 and reported_id = $2', [ida.id, berit.id])).length

  it('needs a reason: without one nothing is sent, and the sentence shows under the chips', async () => {
    const { ida, berit, conversation } = await pair()
    const { safety } = await opened(ida)
    safety.start({ memberId: berit.id, name: 'Berit Geblockt', conversationId: conversation })
    safety.askReport()

    expect(await safety.sendReport()).toBe(false)
    expect(safety.reasonMissing).toBe(true)
    expect(safety.step).toBe('report')
    expect(await reports(ida, berit)).toBe(0)

    safety.pick('spam')
    expect(safety.reasonMissing).toBe(false)
    safety.setNote('  Schreibt mir jeden Abend.  ')
    expect(await safety.sendReport()).toBe(true)
    // The thank-you, with the offer to block; the conversation went along, the note was trimmed.
    expect(safety.step).toBe('thanks')
    const [row] = await sql<{ note: string; conversation_id: string }>(
      'select note, conversation_id from public.reports where reporter_id = $1 and reported_id = $2',
      [ida.id, berit.id],
    )
    expect(row).toEqual({ note: 'Schreibt mir jeden Abend.', conversation_id: conversation })
  })

  it('that is refused keeps the sheet open and says why', async () => {
    const { ida, berit, conversation } = await pair()
    const { safety } = await opened(ida)
    refuse(ida, 'report_member', 'report_rate_limited')
    safety.start({ memberId: berit.id, name: 'Berit Geblockt', conversationId: conversation })
    safety.askReport()
    safety.pick('belaestigung')

    expect(await safety.sendReport()).toBe(false)
    expect(safety.step).toBe('report')
    expect(safety.busy).toBe(false)
    expect(safety.error).toBe(translateSafetyError('report_rate_limited'))
    expect(await reports(ida, berit)).toBe(0)
  })
})

describe('the list of blocked members', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    closeApp()
  })

  it('puts her back with the sentence when "Freigeben" is refused, and lets her go when it is not', async () => {
    const { ida, berit } = await pair()
    expect(await createSafety(ida.client).block(berit.id)).toEqual({ error: null })
    launchApp(newDevice(), { backend: ida.client })
    const safety = useSafetyStore()
    await safety.openBlocks(ida.id)
    expect(safety.blocks.map((b) => b.memberId)).toEqual([berit.id])

    // "Freigeben" asks first; "Behalten" keeps her.
    safety.askUnblock(berit.id)
    expect(safety.confirmingUnblock).toBe(berit.id)
    safety.keepBlock()
    expect(safety.confirmingUnblock).toBeNull()

    refuse(ida, 'unblock_member')
    const refused = safety.unblock(berit.id)
    expect(safety.blocks).toEqual([])
    expect(await refused).toBe(false)
    expect(safety.blocks.map((b) => b.memberId)).toEqual([berit.id])
    expect(safety.unblockError).toBe(translateSafetyError('TypeError: Failed to fetch'))
    expect(await blocked(ida, berit)).toBe(true)

    vi.restoreAllMocks()
    expect(await safety.unblock(berit.id)).toBe(true)
    expect(safety.blocks).toEqual([])
    expect(await blocked(ida, berit)).toBe(false)
  })
})
