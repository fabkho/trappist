import { describe, expect, it } from 'vitest'
import { toMessage, translateChatError } from '@/data/chat'
import {
  canPlayVoice,
  checkVoice,
  clock,
  micProblem,
  mimeOfPath,
  peaksFrom,
  pickRecordingType,
  PEAK_COUNT,
  VOICE_MAX_BYTES,
  VOICE_MAX_MS,
  voiceExtension,
  voiceMime,
} from '@/data/chatVoice'
import { messagePreview } from '@/data/inbox'
import { chat } from '@/copy/chat'

/**
 * Voice messages without a stack (r6): which type a phone records and how it is stored, when a device
 * can play it, the waveform and the clock, the limits, the mic errors, and how a row reads as the app's
 * message and as an inbox line. The upload, `send_voice` and the other member are tests/chat-voice.test.ts.
 */

describe('the recording type', () => {
  it('takes AAC in mp4 first, then opus in webm, then in ogg', () => {
    expect(pickRecordingType(() => true)).toBe('audio/mp4')
    expect(pickRecordingType((t) => t.startsWith('audio/webm') || t.startsWith('audio/ogg'))).toBe('audio/webm;codecs=opus')
    expect(pickRecordingType((t) => t.startsWith('audio/ogg'))).toBe('audio/ogg;codecs=opus')
    expect(pickRecordingType(() => false)).toBeNull()
    expect(pickRecordingType(null)).toBeNull()
    expect(
      pickRecordingType(() => {
        throw new Error('unknown type')
      }),
    ).toBeNull()
  })

  it('stores the real type without its codec, under the extension it has', () => {
    expect(voiceMime('audio/mp4;codecs=mp4a.40.2')).toBe('audio/mp4')
    expect(voiceMime('audio/webm;codecs=opus')).toBe('audio/webm')
    expect(voiceMime('Audio/Ogg; codecs=opus')).toBe('audio/ogg')
    expect(voiceMime('audio/mpeg')).toBeNull()
    expect(voiceMime('')).toBeNull()
    expect(voiceMime(undefined)).toBeNull()
    expect(voiceExtension('audio/mp4')).toBe('m4a')
    expect(voiceExtension('audio/webm')).toBe('webm')
    expect(voiceExtension('audio/ogg')).toBe('ogg')
    expect(mimeOfPath('c/s/0000.m4a')).toBe('audio/mp4')
    expect(mimeOfPath('c/s/0000.webm')).toBe('audio/webm')
    expect(mimeOfPath('c/s/0000.jpg')).toBeNull()
    expect(mimeOfPath(null)).toBeNull()
  })
})

describe('playing it', () => {
  it('asks the device: a WebM an iPhone cannot decode is not offered a play button', () => {
    const iphone = (type: string) => (type.startsWith('audio/mp4') ? 'maybe' : '')
    const chrome = () => 'probably'
    expect(canPlayVoice('audio/mp4', iphone)).toBe(true)
    expect(canPlayVoice('audio/webm', iphone)).toBe(false)
    expect(canPlayVoice('audio/ogg', iphone)).toBe(false)
    expect(canPlayVoice('audio/webm', chrome)).toBe(true)
    // Without an audio element it tries rather than refuses; an unknown type never plays.
    expect(canPlayVoice('audio/webm', null)).toBe(true)
    expect(canPlayVoice(null, chrome)).toBe(false)
  })
})

describe('the waveform and the clock', () => {
  it('draws the loudest slice of each share, the loudest bar at 100, never below the floor', () => {
    const levels = Array.from({ length: 64 }, (_, i) => (i === 10 ? 0.8 : i === 50 ? 0.4 : 0))
    const peaks = peaksFrom(levels)
    expect(peaks).toHaveLength(PEAK_COUNT)
    expect(Math.max(...peaks)).toBe(100)
    expect(Math.min(...peaks)).toBe(8)
    expect(peaks.filter((p) => p === 50)).toHaveLength(1)
    expect(peaksFrom([0, 0, 0, 0])).toEqual([8, 8, 8, 8])
    expect(peaksFrom([])).toEqual([])
    // Fewer readings than bars: one bar each.
    expect(peaksFrom([0.2, 0.4])).toEqual([50, 100])
    // What the database takes: 0 – 100, at most 48.
    expect(peaksFrom(levels, 48).every((p) => p >= 0 && p <= 100)).toBe(true)
  })

  it('writes a timer as 0:07 and a length as it plays', () => {
    expect(clock(0)).toBe('0:00')
    expect(clock(7.9)).toBe('0:07')
    expect(clock(125)).toBe('2:05')
    expect(clock(VOICE_MAX_MS / 1000)).toBe('2:00')
    expect(clock(2.0, true)).toBe('0:02')
    expect(clock(2.4, true)).toBe('0:03')
  })
})

describe('what may be sent', () => {
  const audio = (size: number, type = 'audio/mp4') => new Blob([new Uint8Array(size)], { type })

  it('is two minutes and 3 MB at most, a second at least, a type the bucket takes', () => {
    expect(VOICE_MAX_MS).toBe(120_000)
    expect(VOICE_MAX_BYTES).toBe(3 * 1024 * 1024)
    expect(checkVoice(audio(100_000), 5_000)).toBeNull()
    expect(checkVoice(audio(100_000, 'audio/webm;codecs=opus'), 120_000)).toBeNull()
    expect(checkVoice(audio(100_000), 400)).toBe('short')
    expect(checkVoice(audio(VOICE_MAX_BYTES + 1), 5_000)).toBe('large')
    expect(checkVoice(audio(0), 5_000)).toBe('large')
    expect(checkVoice(audio(100, 'audio/mpeg'), 5_000)).toBe('type')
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
