import type { Locator, Page } from '@playwright/test'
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

/**
 * A finger on the microphone, as a phone sends it: CDP touch events (Playwright's own `touchscreen` can only
 * tap, not hold or slide), which Chromium turns into `pointerdown` / `pointermove` / `pointerup` with
 * `pointerType: 'touch'`, the stream UiComposer's hold gesture listens to. Chromium only (the `voice-record` project).
 */
export interface Finger {
  /** Moves the finger by (dx, dy) from where it went down, in CSS pixels, in a few steps like a thumb. */
  slide(dx: number, dy: number): Promise<void>
  /** Lifts the finger. */
  release(): Promise<void>
}

export async function putFinger(page: Page, target: Locator): Promise<Finger> {
  const box = await target.boundingBox()
  if (box === null) throw new Error('the microphone has no box on screen')
  const x0 = box.x + box.width / 2
  const y0 = box.y + box.height / 2
  const cdp = await page.context().newCDPSession(page)
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] })
  await send('touchStart', x0, y0)
  let x = x0
  let y = y0
  return {
    async slide(dx, dy) {
      const steps = 6
      for (let i = 1; i <= steps; i++) {
        x = x0 + (dx * i) / steps
        y = y0 + (dy * i) / steps
        await send('touchMove', x, y)
        await page.waitForTimeout(30)
      }
    },
    async release() {
      await send('touchEnd', x, y)
      await cdp.detach()
    },
  }
}
