import { readFileSync } from 'node:fs'
import { createChat } from '../../app/data/chat'
import type { Member } from '../../tests/support/member'

/**
 * A two-second tone as the phones record it, for the flows that receive a voice message: AAC in mp4
 * (what Safari and Chrome record, and every phone plays) and opus in webm (older Chrome). Made once with
 * ffmpeg (a sine, mono); the files are tests/fixtures/voice.m4a and voice.webm.
 */
export const VOICE_M4A = readFileSync(new URL('../../tests/fixtures/voice.m4a', import.meta.url))
export const VOICE_WEBM = readFileSync(new URL('../../tests/fixtures/voice.webm', import.meta.url))

/** The waveform the seeded message carries (a small hill). */
export const SEEDED_PEAKS = [10, 24, 40, 62, 90, 100, 88, 70, 55, 40, 30, 22, 16, 12, 9, 8]

/**
 * `sender` sends a voice message into the conversation the way her phone does: uploads the recording into
 * her folder and posts it. Resolves to the stored path.
 */
export async function seedVoice(
  sender: Member,
  conversation: string,
  type: 'audio/mp4' | 'audio/webm' = 'audio/mp4',
  durationMs = 2_000,
): Promise<string> {
  const chat = createChat(sender.client)
  const bytes = type === 'audio/mp4' ? VOICE_M4A : VOICE_WEBM
  const uploaded = await chat.uploadVoice(conversation, new Blob([bytes], { type }))
  if (uploaded.error !== null) throw new Error(uploaded.error)
  const sent = await chat.sendMedia(
    conversation,
    { kind: 'voice', path: uploaded.data, durationMs, peaks: SEEDED_PEAKS },
    crypto.randomUUID(),
  )
  if (sent.error !== null) throw new Error(sent.error)
  return uploaded.data
}
