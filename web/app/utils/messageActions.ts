/**
 * The app's own entries in a message's reaction bar (`UiBubble` `actions`, `{ id, label, icon }`).
 *
 * „Melden“ (D7): only on a stored message of somebody else in a group. Never on her own, on a system line, on a message
 * that is still on its way, on a member who has gone (nobody to report), on one the Orga hid already, and never in a
 * 1:1 chat (it stays unreportable, SPEC §9: the Orga does not read chats).
 */
export type MessageAction = { id: 'report'; label: string; icon: 'flag' }

export function messageActions(
  item: { id: string | null; mine: boolean; kind: string; senderId: string | null; hidden: boolean; delivery: string },
  context: { group: boolean; reportLabel: string },
): MessageAction[] {
  const reportable =
    context.group &&
    !item.mine &&
    item.id !== null &&
    item.delivery === 'sent' &&
    item.kind !== 'system' &&
    item.senderId !== null &&
    !item.hidden
  return reportable ? [{ id: 'report', label: context.reportLabel, icon: 'flag' }] : []
}
