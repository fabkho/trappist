import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSafety, translateSafetyError } from '@/data/safety'
import { useInboxStore } from '@/stores/inbox'
import { useMapStore } from '@/stores/map'
import { useSafetyStore } from '@/stores/safety'
import { connectMembers, makeGroup } from './support/conversation'
import { completeMember, signUpMember, type Member } from './support/member'
import { closeApp, launchApp, newDevice } from './support/nuxt'
import { createChat, newClientId } from '@/data/chat'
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

describe('a report of a group message (D7)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    closeApp()
  })

  async function group() {
    const [ida, berit, cora] = [await signUpMember('Ida Meldet'), await signUpMember('Berit Schreibt'), await signUpMember('Cora Liest')]
    for (const m of [ida, berit, cora]) await completeMember(m)
    await connectMembers(ida, berit)
    await connectMembers(ida, cora)
    const conversation = await makeGroup(ida, [berit, cora], 'Lesekreis')
    const sent = await createChat(berit.client).send(conversation, 'Das war nicht nett.', newClientId())
    return { ida, berit, conversation, messageId: sent.data!.id }
  }

  it('opens on the reasons with no menu, names the message, and stores the excerpt with it', async () => {
    const { ida, berit, conversation, messageId } = await group()
    const { safety } = await opened(ida)
    safety.startReport({ memberId: berit.id, name: 'Berit', conversationId: conversation, messageId })
    expect(safety.step).toBe('report')

    expect(await safety.sendReport()).toBe(false)
    expect(safety.reasonMissing).toBe(true)
    safety.pick('belaestigung')
    safety.setNote('  Zum dritten Mal.  ')
    expect(await safety.sendReport()).toBe(true)
    expect(safety.step).toBe('thanks')

    const [row] = await sql<{ message_id: string; item_kind: string; excerpt: string; note: string; conversation_id: string }>(
      'select message_id, item_kind, excerpt, note, conversation_id from public.reports where reporter_id = $1 and reported_id = $2',
      [ida.id, berit.id],
    )
    expect(row).toEqual({
      message_id: messageId,
      item_kind: 'message',
      excerpt: 'Das war nicht nett.',
      note: 'Zum dritten Mal.',
      conversation_id: conversation,
    })
  })

  it('a message of a 1:1 chat is refused with the sentence, and nothing is stored', async () => {
    const [ida, berit] = [await signUpMember('Ida Eins'), await signUpMember('Berit Eins')]
    for (const m of [ida, berit]) await completeMember(m)
    const conversation = await connectMembers(ida, berit)
    const sent = await createChat(berit.client).send(conversation, 'Nur wir zwei.', newClientId())
    const { safety } = await opened(ida)
    safety.startReport({ memberId: berit.id, name: 'Berit', conversationId: conversation, messageId: sent.data!.id })
    safety.pick('spam')

    expect(await safety.sendReport()).toBe(false)
    expect(safety.step).toBe('report')
    expect(safety.error).toBe(translateSafetyError('report_message_unavailable'))
    expect((await sql('select 1 from public.reports where reporter_id = $1', [ida.id])).length).toBe(0)
  })

  it('shares the five a day with the other reports', async () => {
    const { ida, berit, conversation, messageId } = await group()
    const { safety } = await opened(ida)
    for (let i = 0; i < 5; i++) expect(await createSafety(ida.client).report(berit.id, { reason: 'spam' })).toEqual({ error: null })
    safety.startReport({ memberId: berit.id, name: 'Berit', conversationId: conversation, messageId })
    safety.pick('spam')
    expect(await safety.sendReport()).toBe(false)
    expect(safety.error).toBe(translateSafetyError('report_rate_limited'))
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

  // #107: the list re-read after a refusal was taken before the retry let her go; when its answer
  // came late it put her back, though she was free. Now it is the read that is dropped.
  it('does not bring her back when a read taken before "Freigeben" answers after it', async () => {
    const { ida, berit } = await pair()
    expect(await createSafety(ida.client).block(berit.id)).toEqual({ error: null })
    launchApp(newDevice(), { backend: ida.client })
    const safety = useSafetyStore()
    await safety.openBlocks(ida.id)

    // The first "Freigeben" is refused; every read of the list answers late (taken at once).
    const real = ida.client.rpc.bind(ida.client)
    const refused = { data: null, error: { message: 'TypeError: Failed to fetch', details: '', hint: '', code: '' } }
    let refuseNext = true
    let lateReads: Promise<unknown>[] = []
    vi.spyOn(ida.client, 'rpc').mockImplementation(((name: string, args?: object) => {
      if (name === 'unblock_member' && refuseNext) {
        refuseNext = false
        return { then: (resolve: (v: typeof refused) => unknown) => resolve(refused) }
      }
      if (name !== 'my_blocks') return real(name, args as never)
      const answer = real(name, args as never).then((v) => new Promise((ok) => setTimeout(() => ok(v), 100)))
      lateReads.push(answer)
      return answer
    }) as never)

    expect(await safety.unblock(berit.id)).toBe(false)
    expect(safety.blocks.map((b) => b.memberId)).toEqual([berit.id])
    // Tapped again before the re-read answered: this time the database lets her go.
    expect(await safety.unblock(berit.id)).toBe(true)
    expect(safety.blocks).toEqual([])
    await Promise.all(lateReads)
    expect(safety.blocks).toEqual([])

    // A read taken while "Freigeben" is on its way is dropped as well; the next one is believed.
    expect(await createSafety(ida.client).block(berit.id)).toEqual({ error: null })
    lateReads = []
    await safety.loadBlocks()
    expect(safety.blocks.map((b) => b.memberId)).toEqual([berit.id])
    const going = safety.unblock(berit.id)
    const reading = safety.loadBlocks()
    expect(await going).toBe(true)
    await reading
    expect(safety.blocks).toEqual([])
    expect(await blocked(ida, berit)).toBe(false)
  })
})
