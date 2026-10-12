import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { connectMembers } from '../tests/support/conversation'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { sql } from '../tests/support/stack'
import { signInWithSession } from './support/session'
import { seedVoice } from './support/voice'

/**
 * A voice message arrives (docs/parity.md, "Sprachnachrichten"): WebKit cannot fake a microphone
 * (recording is chat-voice-record.spec.ts, Chromium), so Ida's phone is the data layer — upload and
 * `send_voice`, as the app does it — and Berit's is the browser: the bubble arrives live with its
 * length and waveform, plays (one voice at a time, the bar moves, it ends), takes the double-tap ❤️ and the
 * long-press bar like any bubble, and shows in the inbox as „Sprachnachricht“. A recording the device
 * cannot decode (a WebM on an iPhone: `canPlayType` says no) is not offered a play button.
 */

async function contextFor(browser: Browser, member: Member): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ ...test.info().project.use })
  const page = await context.newPage()
  await signInWithSession(page, member)
  return { context, page }
}

async function openChat(page: Page, conversation: string, name: string) {
  await page.goto(`/friends/${conversation}`)
  await expect(page.getByTestId('chat.screen')).toHaveAttribute('data-status', 'ready')
  await expect(page.getByTestId('chat.name')).toHaveText(name)
}

test('a voice message arrives, plays, takes a ❤️, and the inbox names it', async ({ browser }) => {
  const [ida, berit] = await Promise.all([signUpMember('Ida Stimme'), signUpMember('Berit Hört')])
  await Promise.all([completeMember(ida), completeMember(berit)])
  const conversation = await connectMembers(ida, berit)

  const b = await contextFor(browser, berit)
  try {
    await openChat(b.page, conversation, ida.name)
    const voices = b.page.getByTestId('chat.voice')

    // It arrives live, with the length it was sent with and the waveform of the sender.
    await seedVoice(ida, conversation)
    await expect(voices).toHaveCount(1, { timeout: 10_000 })
    await expect(b.page.getByTestId('chat.voiceTime')).toHaveText('0:02')
    await expect(b.page.getByTestId('chat.voiceWave').locator('span')).toHaveCount(16)
    await expect(voices).toHaveAttribute('data-playable', 'true')
    await expect(b.page.getByTestId('chat.voicePlay')).toBeEnabled({ timeout: 10_000 })

    // Play: the button turns to pause, the bar moves, and at the end it is back at the start.
    await b.page.getByTestId('chat.voicePlay').click()
    await expect(voices).toHaveAttribute('data-playing', 'true', { timeout: 10_000 })
    await expect(b.page.getByTestId('chat.voiceWave')).not.toHaveAttribute('data-played', '0', { timeout: 5_000 })
    await expect(voices).not.toHaveAttribute('data-playing', 'true', { timeout: 15_000 })
    await expect(b.page.getByTestId('chat.voiceTime')).toHaveText('0:02')
    await expect(b.page.getByTestId('chat.voiceWave')).toHaveAttribute('data-played', '0')

    // A pause, a tap later (two taps inside 300 ms are a double tap: a ❤️): the sound stops, and goes on.
    await b.page.getByTestId('chat.voicePlay').click()
    await expect(voices).toHaveAttribute('data-playing', 'true')
    await b.page.waitForTimeout(500)
    await b.page.getByTestId('chat.voicePlay').click()
    await expect(voices).not.toHaveAttribute('data-playing', 'true')
    await expect(b.page.getByTestId('chat.reactions')).toHaveCount(0)

    // Double tap on the bubble: ❤️, as on a text; the same again takes it back.
    const message = b.page.getByTestId('chat.message').filter({ has: voices })
    await b.page.getByTestId('chat.voiceWave').dblclick()
    await expect(message.getByTestId('chat.reactions')).toHaveAttribute('data-emoji', '❤️')
    await expect(message.getByTestId('chat.heartPop')).toHaveCount(0, { timeout: 5_000 })
    await b.page.getByTestId('chat.voiceWave').dblclick()
    await expect(message.getByTestId('chat.reactions')).toHaveCount(0)
    await expect(message.getByTestId('chat.heartPop')).toHaveCount(0, { timeout: 5_000 })

    // A long press opens the reaction bar over it.
    const box = (await voices.boundingBox())!
    await b.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await b.page.mouse.down()
    await b.page.waitForTimeout(600)
    await b.page.mouse.up()
    await expect(b.page.getByTestId('chat.reactionBar')).toBeVisible()
    await b.page.locator('[data-testid="chat.reactionPick"][data-emoji="🔥"]').click()
    await expect(message.getByTestId('chat.reactions')).toHaveAttribute('data-emoji', '🔥')

    // What is stored: a voice message with its length and waveform.
    const stored = await sql<{ media_kind: string; media_duration_ms: number; n: number }>(
      `select media_kind, media_duration_ms, cardinality(media_peaks) as n from public.messages where conversation_id = $1 and kind = 'media'`,
      [conversation],
    )
    expect(stored).toEqual([{ media_kind: 'voice', media_duration_ms: 2000, n: 16 }])

    // The inbox says what it was.
    await b.page.goto('/inbox')
    await expect(
      b.page.getByTestId('inbox.conversation').filter({ hasText: ida.name }).getByTestId('inbox.conversationPreview'),
    ).toContainText('Sprachnachricht')
  } finally {
    await b.context.close()
  }
})

test('a recording this device cannot decode (a WebM on an iPhone) has no play button', async ({ browser }) => {
  const [ida, berit] = await Promise.all([signUpMember('Ida Webm'), signUpMember('Berit Safari')])
  await Promise.all([completeMember(ida), completeMember(berit)])
  const conversation = await connectMembers(ida, berit)
  await seedVoice(ida, conversation, 'audio/webm')

  const b = await contextFor(browser, berit)
  try {
    // What Safari on an iPhone answers: mp4 maybe, webm and ogg never.
    await b.page.addInitScript(() => {
      HTMLAudioElement.prototype.canPlayType = (type: string) => (type.includes('mp4') ? 'maybe' : '')
    })
    await openChat(b.page, conversation, ida.name)
    await expect(b.page.getByTestId('chat.voice')).toHaveAttribute('data-duration', '2000')
    await expect(b.page.getByTestId('chat.voicePlay')).toBeDisabled()
    await expect(b.page.getByTestId('chat.voiceUnplayable')).toHaveText('Diese Sprachnachricht kann dein Gerät nicht abspielen.')
    await expect(b.page.getByTestId('chat.voice')).not.toHaveAttribute('data-playable', 'true')
  } finally {
    await b.context.close()
  }
})
