import type { SupabaseClient } from '@supabase/supabase-js'
import { failed, loaded, type Loaded } from './result'
import { translateChatError } from './chat'

// -------------------------------------------------------------------- types

/** One chat-list conversation as the actions address it (a 1:1 or a group): the conversation's id. */
export type ChatListTarget = { conversationId: string }

// ----------------------------------------------------------------- the calls

/**
 * The chat list's own actions (D2): pin a conversation above the rest, hide a 1:1 from the list (a new message brings it
 * back), and show a hidden one again. What the RPCs refuse is the chat's German (`translateChatError`), like `createGroups`.
 * `set_conversation_pin` works for a 1:1 and a group; hiding a group is refused with `group_leave_required`.
 */
export function createChatList(client: SupabaseClient) {
  return {
    /** Pin or unpin a conversation (`set_conversation_pin`); a group needs an active membership. */
    async setConversationPin(conversationId: string, pinned: boolean): Promise<Loaded<null>> {
      const { error } = await client.rpc('set_conversation_pin', { p_conversation: conversationId, p_pinned: pinned })
      if (error) return failed(translateChatError(error.message))
      return loaded(null)
    },

    /** Hide a 1:1 from the list (`hide_conversation`); a group cannot be hidden (`group_leave_required`). */
    async hideConversation(conversationId: string): Promise<Loaded<null>> {
      const { error } = await client.rpc('hide_conversation', { p_conversation: conversationId })
      if (error) return failed(translateChatError(error.message))
      return loaded(null)
    },

    /** Show a hidden 1:1 again (`unhide_conversation`). */
    async unhideConversation(conversationId: string): Promise<Loaded<null>> {
      const { error } = await client.rpc('unhide_conversation', { p_conversation: conversationId })
      if (error) return failed(translateChatError(error.message))
      return loaded(null)
    },
  }
}

export type ChatList = ReturnType<typeof createChatList>
