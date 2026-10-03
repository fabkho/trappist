import { createConnections } from '../../app/data/connections'
import { createInbox } from '../../app/data/inbox'
import type { Member } from './member'

/**
 * Connects two complete members the way the app does (one asks, the other
 * accepts) and returns the conversation the database opened for them.
 */
export async function connectMembers(asking: Member, answering: Member): Promise<string> {
  const asked = await createConnections(asking.client).request(answering.id)
  if (asked.error !== null) throw new Error(`Fixture request failed: ${asked.error}`)
  const accepted = await createConnections(answering.client).respond(asked.data.id!, true)
  if (accepted.error !== null) throw new Error(`Fixture accept failed: ${accepted.error}`)
  const conversation = await createInbox(asking.client).conversationWith(answering.id)
  if (!conversation.data) throw new Error('Fixture: no conversation after the accept')
  return conversation.data
}
