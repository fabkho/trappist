import { afterEach, describe, expect, it } from 'vitest'
import { usePushStore } from '@/stores/push'
import { useSessionStore } from '@/stores/session'
import { closeApp, launchApp, newDevice, type Device } from './support/nuxt'

/**
 * When the app asks for push (stores/push.ts), in every combination: never on a
 * first launch, once after her first request or message, "Nicht jetzt" for good,
 * the offer on the wizard's done screen sharing that memory, nothing where push
 * cannot work. The device's own state (`status`) is what the data layer reports
 * (push.test.ts); here it is set directly.
 */

const VAPID = { vapidPublicKey: 'BMNun7aR1NjIFUBW1DtHaW0M3jPuixLPUONC0-BpAke6gcRApY1sn6dlM8-oxjpcnRBVDneTf8U7I12nFh8LSF0' }
const IDA = { id: 'ida' }

/** An app start on `device` with Ida signed in and the device in `status`. */
function start(device: Device, status: 'off' | 'on' | 'blocked' | 'unsupported' | 'install', publicConfig = VAPID, who = IDA) {
  launchApp(device, { publicConfig })
  useSessionStore().user = who as never
  const push = usePushStore()
  // `follow()` runs at the top of every action; a refresh with no backend is just that.
  void push.refresh()
  push.status = status as never
  return push
}

describe('the prompt in the Inbox', () => {
  afterEach(closeApp)

  it('is not there on a first launch, whatever the device says', () => {
    const push = start(newDevice(), 'off')
    expect(push.promptVisible).toBe(false)
  })

  it('comes after her first request or message, while push is possible and off', () => {
    const push = start(newDevice(), 'off')
    push.noteMoment()
    expect(push.promptVisible).toBe(true)
  })

  it('never shows where push cannot work or is already answered', () => {
    for (const status of ['on', 'blocked', 'unsupported', 'install'] as const) {
      const push = start(newDevice(), status)
      push.noteMoment()
      expect(push.promptVisible, status).toBe(false)
    }
  })

  it('"Nicht jetzt" is for good on this device: a restart, and a later moment, bring nothing', () => {
    const device = newDevice()
    const first = start(device, 'off')
    first.noteMoment()
    first.dismissPrompt()
    expect(first.promptVisible).toBe(false)

    const restarted = start(device, 'off')
    expect(restarted.promptVisible).toBe(false)
    restarted.noteMoment()
    expect(restarted.promptVisible).toBe(false)
  })

  it('is still due after a restart when she did not answer', () => {
    const device = newDevice()
    start(device, 'off').noteMoment()
    expect(start(device, 'off').promptVisible).toBe(true)
  })

  it('is hers alone: another member on the same phone starts at none', () => {
    const device = newDevice()
    start(device, 'off').noteMoment()
    expect(start(device, 'off', VAPID, { id: 'mona' }).promptVisible).toBe(false)
  })
})

describe('the offer on the done screen', () => {
  afterEach(closeApp)

  it('asks while push is possible and off, with no key it asks nothing', () => {
    expect(start(newDevice(), 'off').offerVisible).toBe(true)
    expect(start(newDevice(), 'off', {} as typeof VAPID).offerVisible).toBe(false)
  })

  it('"Später" puts away the Inbox card too: the same memory', () => {
    const device = newDevice()
    const push = start(device, 'off')
    push.dismissPrompt()
    expect(push.offerVisible).toBe(false)
    const restarted = start(device, 'off')
    restarted.noteMoment()
    expect(restarted.promptVisible).toBe(false)
    expect(restarted.offerVisible).toBe(false)
  })

  it('on an iPhone in Safari it is the install line, not a button', () => {
    const push = start(newDevice(), 'install')
    expect(push.offerInstall).toBe(true)
    expect(push.offerVisible).toBe(false)
  })

  it('says nothing when blocked, unsupported or already on', () => {
    for (const status of ['blocked', 'unsupported', 'on'] as const) {
      const push = start(newDevice(), status)
      expect(push.offerVisible, status).toBe(false)
      expect(push.offerInstall, status).toBe(false)
    }
  })
})
