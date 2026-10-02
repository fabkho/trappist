import { describe, expect, it } from 'vitest'
import { translateConnectionError } from '@/data/connections'

/**
 * The German for every refusal the connection functions raise. The refusals
 * themselves are produced for real in connections.test.ts and pgTAP; here each
 * key gets its sentence, as PostgREST hands the message over.
 */
describe('what a refused connect request says', () => {
  it.each([
    ['connection_self', 'Mit dir selbst kannst du dich nicht verbinden.'],
    ['connection_profile_incomplete', 'Verbinden kannst du dich, sobald dein Profil vollständig ist.'],
    ['connection_member_unavailable', 'Dieses Mitglied ist gerade nicht zu erreichen.'],
    ['connection_already_requested', 'Deine Anfrage ist schon unterwegs.'],
    ['connection_already_connected', 'Ihr seid schon verbunden.'],
    ['connection_incoming_pending', 'Sie hat dich schon angefragt. Du kannst ihre Anfrage annehmen.'],
    [
      'connection_rate_limited',
      'Du hast in den letzten 24 Stunden schon 20 Anfragen geschickt. Bitte versuch es später noch einmal.',
    ],
    ['connection_not_found', 'Diese Anfrage gibt es nicht mehr.'],
    ['connection_not_pending', 'Diese Anfrage ist schon beantwortet.'],
    ['connection_answer_required', 'Bitte nimm die Anfrage an oder lehne sie ab.'],
    ['not_signed_in', 'Bitte melde dich noch einmal an.'],
    ['JWT expired', 'Bitte melde dich noch einmal an.'],
    ['TypeError: Failed to fetch', 'Keine Verbindung. Bitte versuch es noch einmal, wenn du wieder online bist.'],
    ['something nobody planned for', 'Da ist etwas schiefgegangen. Bitte versuch es noch einmal.'],
  ])('%s', (key, sentence) => {
    expect(translateConnectionError(key)).toBe(sentence)
  })
})
