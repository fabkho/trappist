import { describe, expect, it } from 'vitest'
import { CHAT_ERROR_KEYS, translateChatError } from '@/data/chat'
import { CHAT_ERROR_CODES, chatErrorCode } from '#layers/chat/app/utils/errors'

/**
 * The chat layer names the refusals as codes (`@fabkho/chat`, `app/utils/errors.ts`); this app words them
 * (`data/chat.ts`). A code added to the layer without a sentence here would reach a member as a raw code or as
 * the profile layer's fallback, so every code needs one.
 */
describe('the layer\'s chat error codes', () => {
  it('has a Trappist sentence for every code', () => {
    const fallback = translateChatError('something nobody worded')
    for (const code of CHAT_ERROR_CODES) {
      expect(CHAT_ERROR_KEYS, code).toContain(code)
      const sentence = translateChatError(code)
      expect(sentence, code).not.toBe(fallback)
      expect(sentence, code).not.toContain(code)
    }
  })

  it('words a refusal the way translateChatError does: the same match, the same sentence', () => {
    for (const message of ['message_empty', 'MESSAGE_RATE_LIMITED', 'klipy_unavailable']) {
      expect(translateChatError(message), message).toBe(translateChatError(chatErrorCode(message)!))
    }
    // The storage's own messages are worded here too (the sentence names the picture's size, so it is not the code's).
    const fallback = translateChatError('something nobody worded')
    for (const message of ['Object exceeded the maximum allowed size', 'invalid mime type image/tiff']) {
      expect(chatErrorCode(message), message).not.toBeNull()
      expect(translateChatError(message), message).not.toBe(fallback)
    }
  })
})
