/**
 * Voice messages (r6): what the bucket and the database take, and this app's limits. The recording
 * types, the waveform, `checkVoice`, the recorder and the player live in the UI base
 * (`#ui/utils/chat/voice`, `useVoiceRecorder`, `useVoicePlayer`, README "Chat"); what a recording may
 * be is Bookretreats' policy, so the limits stay here. docs/parity.md has the type matrix.
 *
 * The three stored types are here too, although the base knows them: `data/` is plain TypeScript that
 * the Playwright flows load under Node, which does not strip types in `node_modules`, so the data layer
 * cannot import the base's `.ts`. A test (tests/chat-voice-rules.test.ts) holds the two lists equal.
 *
 * **Limits.** At most two minutes (`VOICE_MAX_MS`, the database's 120000), at most 3 MB (the bucket),
 * a recording is asked for 48 kbit/s (speech; two minutes ≈ 0.7 MB), a tap shorter than a second is no message.
 */
import type { VoiceLimits } from '#ui/utils/chat/voice'

/** The longest recording, in milliseconds. The database holds the same number. */
export const VOICE_MAX_MS = 120_000
/** Shorter than this is a slip of the finger, not a message. */
export const VOICE_MIN_MS = 1_000
/** The bucket's limit for an object. */
export const VOICE_MAX_BYTES = 3 * 1024 * 1024

/** The three types a recording is stored as (the object's `mimetype`; the database checks it against the extension). */
export const VOICE_TYPES = [
  { mime: 'audio/mp4', ext: 'm4a' },
  { mime: 'audio/webm', ext: 'webm' },
  { mime: 'audio/ogg', ext: 'ogg' },
] as const

/** `audio/webm;codecs=opus` → `audio/webm`: the type as the database stores it; null for anything else. */
export function voiceMime(type: string | null | undefined): (typeof VOICE_TYPES)[number]['mime'] | null {
  const base = (type ?? '').split(';')[0]!.trim().toLowerCase()
  return VOICE_TYPES.find((t) => t.mime === base)?.mime ?? null
}

/** The extension a recording of this type is stored under. */
export function voiceExtension(mime: (typeof VOICE_TYPES)[number]['mime']): string {
  return VOICE_TYPES.find((t) => t.mime === mime)!.ext
}

/** What `checkVoice` holds a finished recording to. */
export const VOICE_LIMITS: VoiceLimits = { minMs: VOICE_MIN_MS, maxBytes: VOICE_MAX_BYTES }
