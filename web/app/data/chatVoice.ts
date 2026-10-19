/**
 * Voice messages (r6): this app's limits. The recording and stored types (`voiceMime`, `voiceExtension`),
 * the waveform, `checkVoice`, the recorder and the player live in the UI base (`@fabkho/ui/pure/voice`,
 * which loads in plain Node, so the data layer and the Playwright flows use it; `useVoiceRecorder`,
 * `useVoicePlayer`; README "Chat"). What a recording may be is Bookretreats' policy, so the limits stay
 * here. docs/parity.md has the type matrix.
 *
 * **Limits.** At most two minutes (`VOICE_MAX_MS`, the database's 120000), at most 3 MB (the bucket),
 * a recording is asked for 48 kbit/s (speech; two minutes ≈ 0.7 MB), a tap shorter than a second is no message.
 */
import type { VoiceLimits } from '@fabkho/ui/pure/voice'

/** The longest recording, in milliseconds. The database holds the same number. */
export const VOICE_MAX_MS = 120_000
/** Shorter than this is a slip of the finger, not a message. */
export const VOICE_MIN_MS = 1_000
/** The bucket's limit for an object. */
export const VOICE_MAX_BYTES = 3 * 1024 * 1024

/** What `checkVoice` holds a finished recording to. */
export const VOICE_LIMITS: VoiceLimits = { minMs: VOICE_MIN_MS, maxBytes: VOICE_MAX_BYTES }
