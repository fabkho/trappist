import { inviteState, type InviteState } from '#layers/chat/app/utils/inviteState'
import type { FeedPost } from '~/data/feed'
import { chatMembership, inviteeNames } from '~/data/feedBook'

/**
 * What a call's group chat shows to its viewer (docs/plans/groups.md, § UI's table): the chat layer's `inviteState` from the
 * post's book, the same for the card under the call and for the sheet „Wer liest mit?“.
 */
export function chatStateOf(post: FeedPost): InviteState {
  const book = post.book
  if (!book) return 'none'
  return inviteState({
    isAuthor: post.mine,
    joined: book.joined,
    joinerCount: book.joinCount,
    group: { exists: book.groupId !== null, open: book.groupOpen },
    membership: chatMembership(book),
  })
}

/** Whom the author's creation invites, for the line under „Gruppenchat erstellen“. */
export function inviteesOf(post: FeedPost): { names: string[]; more: number } {
  return post.book ? inviteeNames(post.book) : { names: [], more: 0 }
}
