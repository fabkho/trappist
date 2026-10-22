import type { SupabaseClient } from '@supabase/supabase-js'
import { done, failed, loaded, refusedWith, type Done, type Loaded } from './result'
import { avatarPublicUrl, translateProfileError } from './profile'

// -------------------------------------------------------------------- types

/**
 * Why a member reports another (#20), as the database stores it. The keys are
 * the contract; `REPORT_REASON_LABELS` words them, in this order, for the
 * report sheet.
 */
export const REPORT_REASONS = ['belaestigung', 'spam', 'unangemessen', 'fake', 'sonstiges'] as const
export type ReportReason = (typeof REPORT_REASONS)[number]

export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  belaestigung: 'Belästigung',
  spam: 'Spam oder Werbung',
  unangemessen: 'Unangemessene Inhalte',
  fake: 'Falsches Profil',
  sonstiges: 'Etwas anderes',
}

/** The longest note to the organizer (characters, after trimming). The database decides. */
export const REPORT_NOTE_MAX = 1000
/** How many reports one member may send in 24 hours. The database counts. */
export const REPORTS_PER_DAY = 5

/** A member she has blocked, for the list in the settings ("Blockierte Mitglieder"). */
export type BlockedMember = {
  memberId: string
  name: string
  /** Public URL of her photo, versioned; null → `initialsAvatar(name)`. */
  avatarUrl: string | null
  /** ISO timestamp of the block. */
  blockedAt: string
}

export type Report = {
  reason: ReportReason
  /** Optional words for the organizer; blank is none. */
  note?: string | null
  /** The conversation it happened in, when reported from the chat. */
  conversationId?: string | null
}

// ------------------------------------------------------------- German errors

/**
 * Every refusal the block and report functions raise, keyed by the database's
 * exception message. Anything else (no connection, an expired session) is the
 * profile layer's sentence. Nothing here ever says that somebody blocked her:
 * the database never tells, so there is nothing to word.
 */
const RULES: Array<{ match: string; sentence: string }> = [
  { match: 'block_self', sentence: 'Dich selbst kannst du nicht blockieren.' },
  { match: 'block_member_unavailable', sentence: 'Dieses Mitglied gibt es nicht mehr.' },
  { match: 'report_self', sentence: 'Dich selbst kannst du nicht melden.' },
  { match: 'report_reason_invalid', sentence: 'Bitte wähle einen Grund aus.' },
  {
    match: 'report_note_too_long',
    sentence: 'Deine Nachricht an die Organisatorin darf höchstens 1000 Zeichen lang sein.',
  },
  { match: 'report_member_unavailable', sentence: 'Dieses Mitglied gibt es nicht mehr.' },
  { match: 'report_message_unavailable', sentence: 'Diese Nachricht gibt es nicht mehr oder lässt sich nicht melden.' },
  {
    match: 'report_conversation_invalid',
    sentence: 'Das Gespräch konnte nicht angehängt werden. Bitte versuch es noch einmal.',
  },
  {
    match: 'report_rate_limited',
    sentence:
      'Du hast in den letzten 24 Stunden schon 5 Meldungen geschickt. Wenn es dringend ist, wende dich bitte direkt an die Organisatorin.',
  },
]

/** German sentence for a refusal from the block and report functions. */
export function translateSafetyError(message: string): string {
  const m = message.toLowerCase()
  return RULES.find((r) => m.includes(r.match))?.sentence ?? translateProfileError(message)
}

/** The keys `translateSafetyError` knows, for tests and parity docs. */
export const SAFETY_ERROR_KEYS = RULES.map((r) => r.match)

// ----------------------------------------------------------------- the calls

/**
 * Blocking and reporting (spec 4.4, #19, #20). Framework-free like
 * `createProfile`. Every rule is the database's:
 *
 * - **Block** hides the two members from each other, both ways, everywhere
 *   (map, profile sheet, requests, inbox, chat, live events); pending requests
 *   between them end; a conversation is kept but hidden until she unblocks.
 *   The member she blocked is never told and cannot find out from anything
 *   she can call: for her, it is as if the other one had left.
 * - **Report** goes to the organizer only. She cannot read it back, the
 *   reported member never learns of it. Offer to block afterwards (#20).
 *
 * After `block` or `unblock`, reload the map and the inbox (the database also
 * sends her own devices `inbox.changed` for that member).
 */
export function createSafety(client: SupabaseClient) {
  return {
    /** Blocks `memberId`. Blocking twice is harmless. */
    async block(memberId: string): Promise<Done> {
      const { error } = await client.rpc('block_member', { p_member: memberId })
      if (error) {
        if (error.code === '22P02') return refusedWith(translateSafetyError('block_member_unavailable'))
        return refusedWith(translateSafetyError(error.message))
      }
      return done()
    },

    /** Lifts her block of `memberId`; what was kept (the connection, the conversation) is back. */
    async unblock(memberId: string): Promise<Done> {
      const { error } = await client.rpc('unblock_member', { p_member: memberId })
      if (error) {
        if (error.code === '22P02') return done()
        return refusedWith(translateSafetyError(error.message))
      }
      return done()
    },

    /** Whom she has blocked, newest first. */
    async listBlocks(): Promise<Loaded<BlockedMember[]>> {
      const { data, error } = await client.rpc('my_blocks')
      if (error || !data) return failed(translateSafetyError(error?.message ?? ''))
      return loaded(
        (
          data as Array<{
            member_id: string
            name: string | null
            avatar_path: string | null
            updated_at: string
            blocked_at: string
          }>
        ).map((r) => ({
          memberId: r.member_id,
          name: r.name ?? '',
          avatarUrl: r.avatar_path ? avatarPublicUrl(client, r.avatar_path) : null,
          blockedAt: r.blocked_at,
        })),
      )
    },

    /**
     * Reports one message of a group (D7): the reported member is its sender, the words go to the organizer as an excerpt
     * and nothing else of the group does. Same reasons, note and limit (5 a day) as `report`. Only group messages: a 1:1
     * message is refused (`report_message_unavailable`).
     */
    async reportMessage(messageId: string, { reason, note = null }: Pick<Report, 'reason' | 'note'>): Promise<Done> {
      const { error } = await client.rpc('report_chat_message', { p_message: messageId, p_reason: reason, p_note: note })
      if (error) {
        if (error.code === '22P02') return refusedWith(translateSafetyError('report_message_unavailable'))
        return refusedWith(translateSafetyError(error.message))
      }
      return done()
    },

    /**
     * Reports `memberId` to the organizer with a reason, an optional note and,
     * from the chat, the conversation. Resolves to nothing: there is nothing
     * she can read back.
     */
    async report(memberId: string, { reason, note = null, conversationId = null }: Report): Promise<Done> {
      const { error } = await client.rpc('report_member', {
        p_member: memberId,
        p_reason: reason,
        p_note: note,
        p_conversation: conversationId,
      })
      if (error) {
        if (error.code === '22P02') return refusedWith(translateSafetyError('report_member_unavailable'))
        return refusedWith(translateSafetyError(error.message))
      }
      return done()
    },
  }
}

export type Safety = ReturnType<typeof createSafety>
