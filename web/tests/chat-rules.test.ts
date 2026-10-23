import { describe, expect, it } from 'vitest'
import { CHAT_ERROR_KEYS, systemText, toMessage, translateChatError } from '@/data/chat'

/**
 * The German for every refusal the chat and phone functions raise. The
 * refusals themselves are produced for real in chat.test.ts and pgTAP; here
 * each key gets its sentence, as PostgREST hands the message over.
 */
describe('what a refused message says', () => {
  const cases: Array<[string, string]> = [
    ['message_conversation_unavailable', 'Dieses Gespräch ist gerade nicht verfügbar.'],
    ['message_empty', 'Schreib zuerst etwas.'],
    ['message_too_long', 'Eine Nachricht darf höchstens 2000 Zeichen lang sein.'],
    ['message_book_invalid', 'Dieser Lesestand konnte nicht gesendet werden. Bitte prüf die Angaben.'],
    ['message_reply_unavailable', 'Auf diese Nachricht kannst du nicht antworten.'],
    ['message_rate_limited', 'Du hast gerade sehr viele Nachrichten geschickt. Bitte warte einen Moment.'],
    ['message_client_id_required', 'Die Nachricht konnte nicht gesendet werden. Bitte versuch es noch einmal.'],
    ['message_client_id_reused', 'Die Nachricht konnte nicht gesendet werden. Bitte versuch es noch einmal.'],
    [
      'phone_invalid',
      'Das sieht nicht nach einer Telefonnummer aus. Bitte gib sie mit Vorwahl ein, z. B. 0151 23456789.',
    ],
    ['phone_missing', 'Gib zuerst deine Telefonnummer ein, dann kannst du sie teilen.'],
    ['host_only', 'Nur die Gastgeberin kann ein Gespräch ohne Verbindung beginnen.'],
    ['host_profile_incomplete', 'Vervollständige zuerst dein Profil, dann kannst du anderen schreiben.'],
    ['host_member_unavailable', 'Diesem Mitglied kannst du gerade nicht schreiben.'],
    ['media_kind_unknown', 'Das Bild konnte nicht gesendet werden. Bitte versuch es noch einmal.'],
    ['media_size_invalid', 'Das Bild konnte nicht gesendet werden. Bitte versuch es noch einmal.'],
    ['media_path_invalid', 'Das Bild konnte nicht gesendet werden. Bitte versuch es noch einmal.'],
    ['media_missing', 'Das Bild ist nicht angekommen. Bitte versuch es noch einmal.'],
    ['media_type_invalid', 'Bitte schick ein Foto als JPEG, WebP oder PNG oder ein GIF.'],
    ['exceeded the maximum allowed size', 'Das Bild ist zu groß. Es darf höchstens 2 MB haben.'],
    ['mime type', 'Bitte schick ein Foto als JPEG, WebP oder PNG oder ein GIF.'],
    ['media_url_invalid', 'Das GIF konnte nicht gesendet werden. Bitte versuch es noch einmal.'],
    ['media_duration_invalid', 'Die Sprachnachricht konnte nicht gesendet werden. Bitte versuch es noch einmal.'],
    ['media_peaks_invalid', 'Die Sprachnachricht konnte nicht gesendet werden. Bitte versuch es noch einmal.'],
    ['media_too_large', 'Die Datei ist zu groß.'],
    ['klipy_unavailable', 'KLIPY antwortet gerade nicht. Bitte versuch es gleich noch einmal.'],
    ['account_banned', 'Dein Konto ist gesperrt. Wende dich bitte an die Organisatorin.'],
    ['not_signed_in', 'Bitte melde dich noch einmal an.'],
    ['TypeError: Failed to fetch', 'Keine Verbindung. Bitte versuch es noch einmal, wenn du wieder online bist.'],
    ['something nobody planned for', 'Da ist etwas schiefgegangen. Bitte versuch es noch einmal.'],
  ]

  it.each(cases)('%s', (key, sentence) => {
    expect(translateChatError(key)).toBe(sentence)
  })

  it('has a sentence for every key the database raises', () => {
    expect(CHAT_ERROR_KEYS.every((key) => cases.some(([k]) => k === key))).toBe(true)
  })
})

describe('a message as the app reads it', () => {
  it('words the system line', () => {
    expect(systemText('connected')).toBe('Ihr seid jetzt verbunden.')
    expect(systemText('host_opened')).toBe('Die Gastgeberin hat dieses Gespräch begonnen.')
    expect(systemText('unknown')).toBe('')
  })

  it('maps a row to camelCase', () => {
    expect(
      toMessage({
        id: 'm',
        conversation_id: 'c',
        sender_id: 's',
        kind: 'text',
        body: 'Hallo',
        client_id: 'k',
        created_at: 't',
        read_at: null,
      }),
    ).toEqual({
      id: 'm',
      conversationId: 'c',
      senderId: 's',
      kind: 'text',
      body: 'Hallo',
      clientId: 'k',
      createdAt: 't',
      readAt: null,
      replyTo: null,
      media: null,
      book: null,
      actorId: null,
      subjectId: null,
      hidden: false,
      chapterId: null,
      spoiler: false,
      buddyReadId: null,
    })
  })

  it('reads hidden_at as the Orga\'s hide (D7)', () => {
    const row = { id: 'm', conversation_id: 'c', sender_id: 's', kind: 'text' as const, body: '', client_id: 'k', created_at: 't', read_at: null }
    expect(toMessage({ ...row, hidden_at: '2027-05-06T10:00:00Z' }).hidden).toBe(true)
    expect(toMessage({ ...row, hidden_at: null }).hidden).toBe(false)
  })
})
