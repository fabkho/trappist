import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { connectMembers } from '../tests/support/conversation'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { sql } from '../tests/support/stack'
import { signInWithSession } from './support/session'
import { putFinger } from './support/voice'

/**
 * Recording a voice message (docs/parity.md, "Sprachnachrichten"), in Chromium with a fake microphone
 * (the `voice-record` project of playwright.config.ts: `--use-fake-device-for-media-stream`, no prompt, a
 * generated tone). WebKit cannot fake one, so receiving and playing are chat-voice.spec.ts there. One journey:
 * the mic stands where send is while the field is empty; a tap starts, the capsule becomes the recording
 * bar with a live timer; ✕ throws it away; a tap too short is no message; send posts it, it
 * shows at once on Ida's side and live on Berit's, in the best type the browser records (audio/mp4, else
 * webm), with a length and a waveform; a denied microphone is told in German; a recording stops
 * itself at two minutes and can still be sent; a send without a connection fails and a tap sends it again.
 * (The click here is a mouse click: the composer's tap fallback, the hands-free panel. The second test is the
 * hold gesture with a finger.)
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

const voiceRows = (conversation: string) =>
  sql<{ media_path: string; media_duration_ms: number; peaks: number; mime: string }>(
    `select m.media_path, m.media_duration_ms, cardinality(m.media_peaks) as peaks, o.metadata ->> 'mimetype' as mime
       from public.messages m join storage.objects o on o.bucket_id = 'chat-media' and o.name = m.media_path
      where m.conversation_id = $1 and m.media_kind = 'voice' order by m.created_at`,
    [conversation],
  )

test('Ida records a voice message and Berit receives it; a recording stops itself at two minutes, and a send without a connection is sent again by a tap', async ({ browser }) => {
  const [ida, berit] = await Promise.all([signUpMember('Ida Aufnahme'), signUpMember('Berit Empfang')])
  await Promise.all([completeMember(ida), completeMember(berit)])
  const conversation = await connectMembers(ida, berit)

  const a = await contextFor(browser, ida)
  const b = await contextFor(browser, berit)
  try {
    await openChat(a.page, conversation, berit.name)
    await openChat(b.page, conversation, ida.name)

    // Nothing to send: the microphone where send is; with a word in the field, send again.
    await expect(a.page.getByTestId('chat.record')).toBeVisible()
    await expect(a.page.getByTestId('chat.send')).toHaveCount(0)
    await a.page.getByTestId('chat.input').fill('Moment …')
    await expect(a.page.getByTestId('chat.send')).toBeVisible()
    await expect(a.page.getByTestId('chat.record')).toHaveCount(0)
    await a.page.getByTestId('chat.input').fill('')

    // A tap starts: the capsule is the recording bar, the pills give way to one line, the timer runs.
    await a.page.getByTestId('chat.record').click()
    await expect(a.page.getByTestId('chat.recorder')).toBeVisible()
    await expect(a.page.getByTestId('chat.input')).toHaveCount(0)
    await expect(a.page.getByTestId('chat.actions')).toHaveCount(0)
    await expect(a.page.getByTestId('chat.recordingStatus')).toContainText('Aufnahme läuft')
    await expect(a.page.getByTestId('chat.voiceTimer')).not.toHaveText('0:00', { timeout: 5_000 })

    // ✕ throws it away: nothing is sent, the field is back.
    await a.page.getByTestId('chat.voiceCancel').click()
    await expect(a.page.getByTestId('chat.recorder')).toHaveCount(0)
    await expect(a.page.getByTestId('chat.input')).toBeVisible()
    expect(await voiceRows(conversation)).toHaveLength(0)

    // Too short is a slip of the finger.
    await a.page.getByTestId('chat.record').click()
    await expect(a.page.getByTestId('chat.recorder')).toBeVisible()
    await a.page.getByTestId('chat.voiceSend').click()
    await expect(a.page.getByTestId('chat.mediaError')).toHaveText('Die Aufnahme war zu kurz. Halte sie etwas länger.')
    await expect(a.page.getByTestId('chat.recorder')).toHaveCount(0)
    expect(await voiceRows(conversation)).toHaveLength(0)

    // A real one: two seconds and a bit, then send.
    await a.page.getByTestId('chat.record').click()
    await expect(a.page.getByTestId('chat.voiceTimer')).toHaveAttribute('data-ms', /^[2-9]\d{3}$/, { timeout: 10_000 })
    await a.page.getByTestId('chat.voiceSend').click()
    await expect(a.page.getByTestId('chat.recorder')).toHaveCount(0)
    await expect(a.page.getByTestId('chat.voice')).toHaveCount(1)
    await expect(b.page.getByTestId('chat.voice')).toHaveCount(1, { timeout: 15_000 })
    await expect(b.page.getByTestId('chat.voicePlay')).toBeEnabled({ timeout: 10_000 })

    const [row] = await voiceRows(conversation)
    expect(row!.media_path).toMatch(new RegExp(`^${conversation}/${ida.id}/[0-9a-f-]{36}\\.(m4a|webm)$`))
    expect(['audio/mp4', 'audio/webm']).toContain(row!.mime)
    expect(row!.media_duration_ms).toBeGreaterThanOrEqual(2_000)
    expect(row!.media_duration_ms).toBeLessThan(8_000)
    expect(row!.peaks).toBeGreaterThan(5)
    await expect(b.page.getByTestId('chat.voiceTime')).toHaveText(/^0:0[2-8]$/)
    // Mine is playable on my own phone as well (from its own copy until the stored one is there).
    await expect(a.page.getByTestId('chat.voicePlay')).toBeEnabled()
    await a.page.getByTestId('chat.voicePlay').click()
    await expect(a.page.getByTestId('chat.voice')).toHaveAttribute('data-playing', 'true', { timeout: 5_000 })
    await a.page.getByTestId('chat.voicePlay').click()

    // A microphone that is switched off: told in German, nothing starts.
    await a.page.evaluate(() => {
      navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error('denied'), { name: 'NotAllowedError' }))
    })
    await a.page.getByTestId('chat.record').click()
    await expect(a.page.getByTestId('chat.mediaError')).toHaveText(
      'Dein Mikrofon ist für diese App ausgeschaltet. Erlaube es in den Einstellungen deines Geräts oder Browsers und versuch es noch einmal.',
    )
    await expect(a.page.getByTestId('chat.recorder')).toHaveCount(0)

    // A recording stops itself at two minutes and can still be sent; a send without a connection
    // fails and a tap sends it again.
    // A fresh page (the microphone works again), its clock running ahead by itself: two minutes of the timer in a moment.
    await a.page.clock.install()
    await openChat(a.page, conversation, berit.name)
    await a.page.getByTestId('chat.record').click()
    // The bar is there while the microphone is still being asked for; the timer moving says it records.
    await expect(a.page.getByTestId('chat.voiceTimer')).not.toHaveText('0:00', { timeout: 10_000 })
    await a.page.clock.runFor(121_000)
    await expect(a.page.getByTestId('chat.recordingStatus')).toContainText('Länger als 2 Minuten geht nicht')
    await expect(a.page.getByTestId('chat.voiceTimer')).toHaveText('2:00')
    await expect(a.page.getByTestId('chat.voiceSend')).toBeEnabled()
    await a.page.clock.resume()

    // Without a connection the upload fails: the bubble reads failed and waits for a tap.
    await a.context.setOffline(true)
    await a.page.getByTestId('chat.voiceSend').click()
    await expect(a.page.getByTestId('chat.voice')).toHaveCount(2)
    await expect(a.page.getByTestId('chat.failed')).toBeVisible({ timeout: 15_000 })
    expect(await voiceRows(conversation)).toHaveLength(1)

    await a.context.setOffline(false)
    await a.page.getByTestId('chat.retry').click()
    await expect.poll(async () => (await voiceRows(conversation)).length, { timeout: 20_000 }).toBe(2)
    const [, long] = await voiceRows(conversation)
    expect(long!.media_duration_ms).toBe(120_000)
    await expect(a.page.getByTestId('chat.failed')).toHaveCount(0)
    await expect(a.page.getByTestId('chat.voiceTime').last()).toHaveText('2:00')
  } finally {
    await a.context.close()
    await b.context.close()
  }
})

test('Ida holds the microphone: release sends one message, a slide up locks it for Send, a slide to the side throws it away and uploads nothing, a short tap records hands-free', async ({ browser }) => {
  const [ida, berit] = await Promise.all([signUpMember('Ida Halten'), signUpMember('Berit Zuhören')])
  await Promise.all([completeMember(ida), completeMember(berit)])
  const conversation = await connectMembers(ida, berit)

  const a = await contextFor(browser, ida)
  try {
    await openChat(a.page, conversation, berit.name)
    // What leaves the phone for the storage: a recording that is thrown away must never get here.
    let uploads = 0
    a.page.on('request', (request) => {
      if (request.method() !== 'GET' && request.url().includes('/storage/v1/object/chat-media')) uploads += 1
    })
    const mic = a.page.getByTestId('chat.record')
    const rows = async () => (await voiceRows(conversation)).length

    // Hold and release: it records while the finger is down (the bar, the hint to slide) and release sends ONE message.
    let finger = await putFinger(a.page, mic)
    await expect(a.page.getByTestId('chat.recorder')).toBeVisible()
    await expect(a.page.getByTestId('chat.holdHint')).toBeVisible()
    await expect(a.page.getByTestId('chat.voiceTimer')).toHaveAttribute('data-ms', /^[1-9]\d{3}$/, { timeout: 10_000 })
    await finger.release()
    await expect(a.page.getByTestId('chat.recorder')).toHaveCount(0)
    await expect(a.page.getByTestId('chat.voice')).toHaveCount(1)
    await expect.poll(rows, { timeout: 15_000 }).toBe(1)
    expect(uploads).toBe(1)

    // Slide up: locked. The finger lifts and it keeps recording (✕ and Send in the panel); Send sends it.
    finger = await putFinger(a.page, mic)
    await expect(a.page.getByTestId('chat.voiceTimer')).toHaveAttribute('data-ms', /^[1-9]\d{3}$/, { timeout: 10_000 })
    await finger.slide(0, -100)
    await expect(a.page.getByTestId('chat.voiceSend')).toBeVisible()
    await expect(a.page.getByTestId('chat.voiceCancel')).toBeVisible()
    await finger.release()
    await a.page.waitForTimeout(800)
    await expect(a.page.getByTestId('chat.recorder')).toBeVisible()
    expect(await rows()).toBe(1)
    expect(uploads).toBe(1)
    await a.page.getByTestId('chat.voiceSend').click()
    await expect(a.page.getByTestId('chat.recorder')).toHaveCount(0)
    await expect.poll(rows, { timeout: 15_000 }).toBe(2)
    expect(uploads).toBe(2)
    await expect(a.page.getByTestId('chat.voice')).toHaveCount(2)

    // Slide toward the start side (left, in German) and release: cancelled, nothing is sent, nothing uploaded.
    finger = await putFinger(a.page, mic)
    await expect(a.page.getByTestId('chat.voiceTimer')).toHaveAttribute('data-ms', /^[1-9]\d{3}$/, { timeout: 10_000 })
    await finger.slide(-130, 0)
    await finger.release()
    await expect(a.page.getByTestId('chat.recorder')).toHaveCount(0)
    await expect(a.page.getByTestId('chat.input')).toBeVisible()
    await expect(a.page.getByTestId('chat.voiceAnnounce')).toHaveText('Aufnahme verworfen.')
    await a.page.waitForTimeout(1_500)
    await expect(a.page.getByTestId('chat.voice')).toHaveCount(2)
    expect(await rows()).toBe(2)
    expect(uploads).toBe(2)

    // A short tap falls back to the hands-free panel: no send, no discard, it records until ✕ or Send.
    const box = (await mic.boundingBox())!
    await a.page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
    await expect(a.page.getByTestId('chat.recorder')).toBeVisible()
    await expect(a.page.getByTestId('chat.voiceTimer')).not.toHaveText('0:00', { timeout: 5_000 })
    await a.page.waitForTimeout(800)
    await expect(a.page.getByTestId('chat.recorder')).toBeVisible()
    await a.page.getByTestId('chat.voiceCancel').click()
    await expect(a.page.getByTestId('chat.recorder')).toHaveCount(0)
    expect(await rows()).toBe(2)
    expect(uploads).toBe(2)
  } finally {
    await a.context.close()
  }
})
