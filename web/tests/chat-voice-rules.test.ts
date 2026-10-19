import { describe, expect, it } from 'vitest'
import { toMessage, translateChatError } from '@/data/chat'
import { VOICE_LIMITS, VOICE_MAX_BYTES, VOICE_MAX_MS, VOICE_MIN_MS, VOICE_TYPES, voiceExtension, voiceMime } from '@/data/chatVoice'
import { checkVoice, micProblem, VOICE_TYPES as BASE_TYPES } from '#ui/utils/chat/voice'
import { messagePreview } from '@/data/inbox'
import { chat } from '@/copy/chat'

/**
 * Voice messages without a stack (r6): the app's limits, the mic errors in German, and how a row reads as
 * the app's message and as an inbox line. Which type a phone records, when a device can play it, the
 * waveform and the clock are the base's (`#ui/utils/chat/voice`) and tested there. The upload, `send_voice` and the other member are tests/chat-voice.test.ts.
 */

describe('what is stored', () => {
  it('takes the real type without its codec, under the extension it has', () => {
    expect(voiceMime('audio/mp4;codecs=mp4a.40.2')).toBe('audio/mp4')
    expect(voiceMime('Audio/Ogg; codecs=opus')).toBe('audio/ogg')
    expect(voiceMime('audio/mpeg')).toBeNull()
    expect(voiceMime(undefined)).toBeNull()
    expect(voiceExtension('audio/mp4')).toBe('m4a')
    expect(voiceExtension('audio/webm')).toBe('webm')
  })

  it('is the list the base knows (the data layer cannot import it, see data/chatVoice.ts)', () => {
    expect(VOICE_TYPES).toEqual(BASE_TYPES)
  })
})

describe('what may be sent', () => {
  const audio = (size: number, type = 'audio/mp4') => new Blob([new Uint8Array(size)], { type })

  it('is two minutes and 3 MB at most, a second at least, a type the bucket takes', () => {
    expect(VOICE_MAX_MS).toBe(120_000)
    expect(VOICE_MAX_BYTES).toBe(3 * 1024 * 1024)
    expect(VOICE_MIN_MS).toBe(1_000)
    expect(checkVoice(audio(100_000), 5_000, VOICE_LIMITS)).toBeNull()
    expect(checkVoice(audio(100_000, 'audio/webm;codecs=opus'), 120_000, VOICE_LIMITS)).toBeNull()
    expect(checkVoice(audio(100_000), 400, VOICE_LIMITS)).toBe('short')
    expect(checkVoice(audio(VOICE_MAX_BYTES + 1), 5_000, VOICE_LIMITS)).toBe('large')
    expect(checkVoice(audio(0), 5_000, VOICE_LIMITS)).toBe('large')
    expect(checkVoice(audio(100, 'audio/mpeg'), 5_000, VOICE_LIMITS)).toBe('type')
    expect(chat.voice.errors.short).toContain('zu kurz')
  })
})

describe('when the microphone does not start', () => {
  it('names the reason, and the denied one clearly in German', () => {
    expect(micProblem({ name: 'NotAllowedError' })).toBe('denied')
    expect(micProblem({ name: 'NotFoundError' })).toBe('none')
    expect(micProblem({ name: 'NotReadableError' })).toBe('busy')
    expect(micProblem({ name: 'NotSupportedError' })).toBe('unsupported')
    expect(micProblem(new Error('x'))).toBe('failed')
    expect(micProblem(null)).toBe('failed')
    expect(chat.voice.problems.denied).toBe(
      'Dein Mikrofon ist für diese App ausgeschaltet. Erlaube es in den Einstellungen deines Geräts oder Browsers und versuch es noch einmal.',
    )
  })

  it('words the database\'s refusals', () => {
    expect(translateChatError('media_duration_invalid')).toContain('Sprachnachricht')
    expect(translateChatError('media_peaks_invalid')).toContain('Sprachnachricht')
    expect(translateChatError('media_too_large')).toBe('Die Datei ist zu groß.')
  })
})

describe('a voice row', () => {
  const row = {
    id: 'm',
    conversation_id: 'c',
    sender_id: 's',
    kind: 'media' as const,
    body: '',
    client_id: 'x',
    created_at: '2026-10-06T10:00:00Z',
    read_at: null,
    media_kind: 'voice' as const,
    media_path: 'c/s/u.m4a',
    media_duration_ms: 12_500,
    media_peaks: [10, 40, 100],
  }

  it('reads as the app\'s message with its length and waveform, and no picture size', () => {
    expect(toMessage(row).media).toEqual({
      kind: 'voice',
      path: 'c/s/u.m4a',
      url: null,
      width: 1,
      height: 1,
      durationMs: 12_500,
      peaks: [10, 40, 100],
    })
    // Its sender left: no path, the recording is gone.
    expect(toMessage({ ...row, sender_id: null, media_path: null }).media?.path).toBeNull()
  })

  it('reads in the inbox as „Sprachnachricht“', () => {
    expect(messagePreview('media', null, 'voice')).toBe('Sprachnachricht')
    expect(messagePreview('media', null, 'image')).toBe('Foto')
    expect(messagePreview('media', null, 'gif')).toBe('GIF')
  })
})
