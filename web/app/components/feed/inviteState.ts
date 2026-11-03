// What a call to read together shows about its group chat, decided from what the database says and nothing else: a
// plain function in Node, so every state is a test and a native port can copy it. The result is a code, never a word
// (the app words each code), and it is the one place D15, D16, D17 and D24 meet:
//
//   none            no chat button and no chat line (not joined; or joined while no group exists yet)
//   authorWaiting   the author's card while nobody is dabei: „Noch kein Gruppenchat“, no button
//   authorCanCreate the author, somebody is dabei, no group yet: the button that creates it
//   authorOpen      the author with the group: the button that opens it
//   invited         joined, the group takes new readers, she is not in (never was, or left): the button that joins
//   in              joined and in the group: the button that opens it
//   closed          joined, not in, the group takes nobody new (D17): a quiet line
//   removed         an admin took her out: no button, no line

/** Her row in the group: in it, left it herself, an admin removed her, or none yet. */
export type InviteMembership = 'active' | 'left' | 'removed' | null

export type InviteInput = {
  /** The call is hers. */
  isAuthor: boolean
  /** She said „Ich bin dabei“. */
  joined: boolean
  /** How many she sees dabei. */
  joinerCount: number
  /** The call's group: whether it exists and whether it takes new readers. */
  group: { exists: boolean; open: boolean }
  membership: InviteMembership
}

export type InviteState = 'none' | 'authorWaiting' | 'authorCanCreate' | 'authorOpen' | 'invited' | 'in' | 'closed' | 'removed'

export function inviteState(input: InviteInput): InviteState {
  const { isAuthor, joined, joinerCount, group, membership } = input
  if (isAuthor) {
    if (!group.exists) return joinerCount > 0 ? 'authorCanCreate' : 'authorWaiting'
    if (membership === 'active') return 'authorOpen'
    // She may come back to her own group, also when it takes nobody new.
    return membership === 'removed' ? 'removed' : 'invited'
  }
  // A chat button only for a member who joined the read, and gone with her „Ich bin dabei“.
  if (!joined || !group.exists) return 'none'
  if (membership === 'active') return 'in'
  if (membership === 'removed') return 'removed'
  return group.open ? 'invited' : 'closed'
}
