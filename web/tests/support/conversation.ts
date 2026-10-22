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

/**
 * Makes a group the way the app does (`create_group`: the creator is admin, the others are her connections, each
 * already in) and returns its conversation id. Throws with the database's key when it refuses.
 */
export async function makeGroup(creator: Member, others: Member[], title: string): Promise<string> {
  const { data, error } = await creator.client.rpc('create_group', {
    p_title: title,
    p_members: others.map((m) => m.id),
    p_client_id: crypto.randomUUID(),
  })
  if (error) throw new Error(`Fixture group failed: ${error.message}`)
  return data as string
}
