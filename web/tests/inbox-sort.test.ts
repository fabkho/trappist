import { describe, expect, it } from 'vitest'
import { byLatestMessage, type ChatOrder } from '@/data/inbox'

/**
 * The chat list's order (owner's round r10, „wie bei WhatsApp“; `data/inbox.ts`):
 * every conversation by its latest message, newest first — hers, the other's or the
 * system line of a fresh connection — and a chat without any message yet below all
 * of them. One list, no unread group beside it. What the store does with this when a
 * message arrives (the row moves up, without a read) is `tests/inbox-store.test.ts`
 * against the stack; here it is the rule itself.
 */

/** A row of the list as the order sees it: her name, and the last thing that happened. */
function chat(name: string, at?: string | null): ChatOrder {
  return { name, lastMessage: at ? { at } : null }
}

const order = (rows: ChatOrder[]) => [...rows].sort(byLatestMessage).map((row) => row.name)

describe('the chat list’s order', () => {
  it('is by the latest message, newest first, whatever the message was', () => {
    expect(
      order([
        chat('Anna', '2027-04-27T10:00:00.000000+00:00'),
        chat('Bea', '2027-04-27T12:00:00.000000+00:00'),
        chat('Cora', '2027-04-27T11:00:00.000000+00:00'),
      ]),
    ).toEqual(['Bea', 'Cora', 'Anna'])
  })

  it('moves a chat up when the newest message belongs to it', () => {
    // The list as it stands: Bea wrote last, then Cora, then Anna.
    const rows = [
      chat('Bea', '2027-04-27T12:00:00.000000+00:00'),
      chat('Cora', '2027-04-27T11:00:00.000000+00:00'),
      chat('Anna', '2027-04-27T10:00:00.000000+00:00'),
    ]
    // Anna's row is patched by the live event, and the list is ordered again: her chat is at the top,
    // without anything being read.
    const patched = rows.map((row) => (row.name === 'Anna' ? chat('Anna', '2027-04-27T13:00:00.000000+00:00') : row))
    expect(order(patched)).toEqual(['Anna', 'Bea', 'Cora'])
  })

  it('stands a chat without a message below all of them, by name', () => {
    expect(
      order([
        chat('Zoe'),
        chat('Anna'),
        chat('Bea', '2027-04-27T12:00:00.000000+00:00'),
        chat('Ada'),
        chat('Cora', '2027-04-27T11:00:00.000000+00:00'),
      ]),
    ).toEqual(['Bea', 'Cora', 'Ada', 'Anna', 'Zoe'])
  })

  it('reads a time the same millisecond by the string, and keeps what it cannot read last', () => {
    // The database's time carries microseconds, which a Date drops: 123.456 ms is after 123.100 ms.
    expect(
      order([
        chat('Anna', '2027-04-27T10:00:00.123100+00:00'),
        chat('Bea', '2027-04-27T10:00:00.123456+00:00'),
      ]),
    ).toEqual(['Bea', 'Anna'])
    // A time that cannot be read is no time: the row stands below the ones that have one.
    expect(order([chat('Anna', 'nonsense'), chat('Bea', '2027-04-27T12:00:00.000000+00:00')])).toEqual(['Bea', 'Anna'])
  })

  it('leaves chats of the same moment in the order they came in', () => {
    // Same instant, same string: the database's own order (last_message_at desc, conversation id) stands.
    const at = '2027-04-27T12:00:00.000000+00:00'
    expect(order([chat('Cora', at), chat('Anna', at), chat('Bea', at)])).toEqual(['Cora', 'Anna', 'Bea'])
  })
})
