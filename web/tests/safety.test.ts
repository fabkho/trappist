import { beforeAll, describe, expect, it } from 'vitest'
import {
  REPORT_REASONS,
  REPORT_REASON_LABELS,
  SAFETY_ERROR_KEYS,
  createSafety,
  translateSafetyError,
} from '@/data/safety'
import { createMembers } from '@/data/members'
import { createInbox } from '@/data/inbox'
import { createChat, newClientId, translateChatError } from '@/data/chat'
import { createConnections } from '@/data/connections'
import { completeMember, signUpMember, type Member } from './support/member'
import { connectMembers } from './support/conversation'
import { sql } from './support/stack'

/**
 * Blocking and reporting through the data layer the profile sheet, the chat
 * and the settings use (#19, #20). Every path is covered in full by
 * supabase/tests/blocks_test.sql and reports_test.sql; here they are walked
 * once from the client: both sides of a block, its end, a report nobody but
 * the organizer reads.
 */

describe('blocking', () => {
  let ida: Member
  let berit: Member
  let conversation: string

  beforeAll(async () => {
    ida = await signUpMember('Ida Testerin')
    berit = await signUpMember('Berit Beispiel')
    for (const m of [ida, berit]) await completeMember(m)
    conversation = await connectMembers(ida, berit)
    await createChat(berit.client).send(conversation, 'Hallo Ida', newClientId())
  })

  const sees = async (viewer: Member, other: Member) => {
    const map = await createMembers(viewer.client).listMapMembers()
    const sheet = await createMembers(viewer.client).getMemberProfile(other.id)
    const inbox = await createInbox(viewer.client).inbox()
    return {
      map: map.data!.some((m) => m.id === other.id),
      sheet: sheet.error === null,
      inbox: inbox.data!.conversations.some((c) => c.memberId === other.id),
    }
  }

  it('hides the two from each other, both ways, and never tells the one who was blocked', async () => {
    expect(await sees(ida, berit)).toEqual({ map: true, sheet: true, inbox: true })

    expect(await createSafety(ida.client).block(berit.id)).toEqual({ error: null })
    expect(await createSafety(ida.client).block(berit.id)).toEqual({ error: null })

    expect(await sees(ida, berit)).toEqual({ map: false, sheet: false, inbox: false })
    expect(await sees(berit, ida)).toEqual({ map: false, sheet: false, inbox: false })

    // Berit's chat still open on her phone: her next message meets the same
    // sentence as any conversation that is gone.
    const sent = await createChat(berit.client).send(conversation, 'Ida?', newClientId())
    expect(sent).toEqual({ data: null, error: translateChatError('message_conversation_unavailable') })
    expect((await createConnections(berit.client).state(ida.id)).data).toEqual({ state: 'none', id: null })

    // Ida lists her; Berit's list is empty and the table shows her nothing.
    const mine = await createSafety(ida.client).listBlocks()
    expect(mine.data).toEqual([
      { memberId: berit.id, name: 'Berit Beispiel', avatarUrl: null, blockedAt: expect.any(String) },
    ])
    expect((await createSafety(berit.client).listBlocks()).data).toEqual([])
    const raw = await berit.client.from('blocks').select('blocker_id').eq('blocked_id', berit.id)
    expect(raw.data).toEqual([])
  })

  it('unblocking brings everything back as it was', async () => {
    expect(await createSafety(ida.client).unblock(berit.id)).toEqual({ error: null })
    expect(await createSafety(ida.client).unblock(berit.id)).toEqual({ error: null })

    expect(await sees(ida, berit)).toEqual({ map: true, sheet: true, inbox: true })
    expect(await sees(berit, ida)).toEqual({ map: true, sheet: true, inbox: true })
    const page = await createChat(ida.client).messages(conversation)
    expect(page.data!.messages.map((m) => m.body)).toEqual(['Hallo Ida', 'connected'])
    expect((await createSafety(ida.client).listBlocks()).data).toEqual([])
  })

  it('refuses herself and nobody', async () => {
    expect(await createSafety(ida.client).block(ida.id)).toEqual({ error: translateSafetyError('block_self') })
    expect(await createSafety(ida.client).block('00000000-0000-4000-8000-000000000000')).toEqual({
      error: translateSafetyError('block_member_unavailable'),
    })
  })
})

describe('reporting', () => {
  let ida: Member
  let berit: Member
  let conversation: string

  beforeAll(async () => {
    ida = await signUpMember('Ida Testerin')
    berit = await signUpMember('Berit Beispiel')
    for (const m of [ida, berit]) await completeMember(m)
    conversation = await connectMembers(ida, berit)
  })

  it('reaches the organizer only, with the reason, the note and the conversation', async () => {
    const reported = await createSafety(ida.client).report(berit.id, {
      reason: 'belaestigung',
      note: '  Sie schreibt mir ständig.  ',
      conversationId: conversation,
    })
    expect(reported).toEqual({ error: null })

    // Neither of them reads it.
    expect((await ida.client.from('reports').select('id').eq('reported_id', berit.id)).data).toEqual([])
    expect((await berit.client.from('reports').select('id').eq('reported_id', berit.id)).data).toEqual([])
    expect((await berit.client.rpc('admin_reports')).error?.message).toContain('admin_only')

    const rows = await sql<{ reason: string; note: string; conversation_id: string }>(
      'select reason, note, conversation_id from public.reports where reporter_id = $1 and reported_id = $2',
      [ida.id, berit.id],
    )
    expect(rows).toEqual([{ reason: 'belaestigung', note: 'Sie schreibt mir ständig.', conversation_id: conversation }])
  })

  it('refuses what the database refuses, in German, and five a day', async () => {
    const safety = createSafety(ida.client)
    expect(await safety.report(ida.id, { reason: 'spam' })).toEqual({ error: translateSafetyError('report_self') })
    expect(await safety.report(berit.id, { reason: 'sonstiges', note: 'x'.repeat(1001) })).toEqual({
      error: translateSafetyError('report_note_too_long'),
    })
    for (let i = 0; i < 4; i++) expect(await safety.report(berit.id, { reason: 'spam' })).toEqual({ error: null })
    expect(await safety.report(berit.id, { reason: 'spam' })).toEqual({
      error: translateSafetyError('report_rate_limited'),
    })
  })
})

describe('the words', () => {
  it('has a label for every reason and a sentence for every key', () => {
    expect(Object.keys(REPORT_REASON_LABELS)).toEqual([...REPORT_REASONS])
    for (const key of SAFETY_ERROR_KEYS) {
      expect(translateSafetyError(`ERROR: ${key}`)).not.toBe(translateSafetyError('something else'))
    }
    // Nothing a member can be told says "blocked".
    for (const key of SAFETY_ERROR_KEYS) expect(translateSafetyError(key)).not.toMatch(/blockiert/i)
  })
})
