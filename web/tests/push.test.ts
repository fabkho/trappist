import { describe, expect, it } from 'vitest'
import { applicationServerKey, createPush, isIos, isStandalone, pushDeviceKey } from '@/data/push'
import { completeMember, signUpMember, type Member } from './support/member'
import { FakeBrowser, memoryStorage, throwawayVapidKey } from './support/push'
import { sql } from './support/stack'

// Push notifications on this device (#18): the states Einstellungen shows, and
// switching on and off through the database's two functions, against the
// local stack. The browser is a stand-in (`FakeBrowser`); the member and the
// database are real.

const KEY = throwawayVapidKey()

async function devices(member: Member) {
  return sql<{ endpoint: string; user_agent: string | null; p256dh: string }>(
    'select endpoint, user_agent, p256dh from public.push_subscriptions where profile_id = $1 order by created_at',
    [member.id],
  )
}

function setup(member: Member, browser = new FakeBrowser(), publicKey = KEY) {
  const storage = memoryStorage()
  const push = createPush(member.client, { publicKey, platform: browser.platform(), storage, memberId: member.id })
  return { push, browser, storage }
}

describe('the device row', () => {
  it('reads each state without asking anything', async () => {
    const ida = await signUpMember('Ida Zustand')

    expect(await setup(ida, new FakeBrowser(), '').push.state()).toBe('unconfigured')

    const iphoneInSafari = new FakeBrowser()
    iphoneInSafari.needsInstall = true
    iphoneInSafari.supported = false
    expect(await setup(ida, iphoneInSafari).push.state()).toBe('install')

    const old = new FakeBrowser()
    old.supported = false
    expect(await setup(ida, old).push.state()).toBe('unsupported')

    const said = new FakeBrowser()
    said.permissionState = 'denied'
    expect(await setup(ida, said).push.state()).toBe('blocked')

    const fresh = new FakeBrowser()
    const { push } = setup(ida, fresh)
    expect(await push.state()).toBe('off')
    expect(fresh.asked).toBe(0)
  })

  it('knows an iPhone outside the home-screen app', () => {
    const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
    expect(isIos(iphone)).toBe(true)
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5)).toBe(true) // an iPad
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 0)).toBe(false)
    expect(isIos('Mozilla/5.0 (Linux; Android 15)')).toBe(false)
    expect(isStandalone({ matchMedia: () => ({ matches: true }) })).toBe(true)
    expect(isStandalone({ matchMedia: () => ({ matches: false }), navigator: { standalone: true } })).toBe(true)
    expect(isStandalone({ matchMedia: () => ({ matches: false }), navigator: {} })).toBe(false)
  })
})

describe('switching on and off', () => {
  it('asks once, subscribes with the app key and stores the device for her', async () => {
    const ida = await signUpMember('Ida Einschalterin')
    const { push, browser, storage } = setup(ida)

    const result = await push.enable()
    expect(result).toEqual({ data: 'on', error: null })
    expect(browser.asked).toBe(1)
    expect(new Uint8Array(browser.subscription!.options.applicationServerKey)).toEqual(applicationServerKey(KEY))

    const rows = await devices(ida)
    expect(rows).toEqual([
      { endpoint: browser.subscription!.endpoint, user_agent: 'Vitest (Push-Test)', p256dh: browser.subscription!.toJSON().keys!.p256dh },
    ])
    expect(storage.getItem(pushDeviceKey(ida.id))).toBe(browser.subscription!.endpoint)
    expect(await push.state()).toBe('on')

    // Again: nothing is asked, the same device stays one row.
    expect((await push.enable()).data).toBe('on')
    expect(browser.asked).toBe(1)
    expect(await devices(ida)).toHaveLength(1)
  })

  it('a "no" is blocked, not an error, and stores nothing', async () => {
    const ida = await signUpMember('Ida Ablehnerin')
    const browser = new FakeBrowser()
    browser.answer = 'denied'
    const { push } = setup(ida, browser)
    expect(await push.enable()).toEqual({ data: 'blocked', error: null })
    expect(await devices(ida)).toEqual([])
  })

  it('without a service worker it says so', async () => {
    const ida = await signUpMember('Ida Ohnewerker')
    const browser = new FakeBrowser()
    browser.hasWorker = false
    const { push } = setup(ida, browser)
    const result = await push.enable()
    expect(result.error).toMatch(/ganz geladen/)
    expect(await devices(ida)).toEqual([])
  })

  it('switching off forgets the device in the database and in the browser', async () => {
    const ida = await signUpMember('Ida Ausschalterin')
    const { push, browser, storage } = setup(ida)
    await push.enable()
    const sub = browser.subscription!

    expect(await push.disable()).toEqual({ data: 'off', error: null })
    expect(sub.unsubscribed).toBe(true)
    expect(await devices(ida)).toEqual([])
    expect(storage.getItem(pushDeviceKey(ida.id))).toBeNull()
    expect(await push.state()).toBe('off')
  })

  it('signing out deletes this device while she may still do it', async () => {
    const ida = await signUpMember('Ida Abmelderin')
    const { push, browser } = setup(ida)
    await push.enable()
    const sub = browser.subscription!
    await push.signOut()
    expect(sub.unsubscribed).toBe(true)
    expect(await devices(ida)).toEqual([])
  })
})

describe('on every start', () => {
  it('confirms her device, renews a dropped one and forgets the old address', async () => {
    const ida = await signUpMember('Ida Neustart')
    const { push, browser } = setup(ida)
    await push.enable()
    const first = browser.subscription!.endpoint
    await sql(`update public.push_subscriptions set last_used_at = now() - interval '3 days' where endpoint = $1`, [first])

    expect(await push.resync()).toBe('on')
    const [confirmed] = await sql<{ fresh: boolean }>(
      `select last_used_at > now() - interval '1 minute' as fresh from public.push_subscriptions where endpoint = $1`,
      [first],
    )
    expect(confirmed?.fresh).toBe(true)

    // The browser dropped the subscription (it does, now and then): a new one, the old address goes.
    browser.subscription = null
    expect(await push.resync()).toBe('on')
    const rows = await devices(ida)
    expect(rows.map((r) => r.endpoint)).toEqual([browser.subscription!.endpoint])
    expect(rows[0]!.endpoint).not.toBe(first)
  })

  it('does nothing for a member who never switched it on here', async () => {
    const ida = await signUpMember('Ida Nie')
    const browser = new FakeBrowser()
    browser.permissionState = 'granted'
    const { push } = setup(ida, browser)
    expect(await push.resync()).toBe('off')
    expect(browser.subscription).toBeNull()
    expect(await devices(ida)).toEqual([])
  })

  it('forgets her device when the browser took the permission back', async () => {
    const ida = await signUpMember('Ida Widerruf')
    const { push, browser } = setup(ida)
    await push.enable()
    browser.permissionState = 'denied'
    expect(await push.resync()).toBe('blocked')
    expect(await devices(ida)).toEqual([])
  })
})

describe('the same phone, another member', () => {
  it('takes the address over when she switches it on, and only her own can be deleted', async () => {
    const ida = await signUpMember('Ida Vorher')
    const mona = await signUpMember('Mona Nachher')
    const browser = new FakeBrowser()
    const asIda = setup(ida, browser)
    await asIda.push.enable()
    const endpoint = browser.subscription!.endpoint

    // Mona on the same browser: off for her until she switches it on.
    const asMona = setup(mona, browser)
    expect(await asMona.push.state()).toBe('off')
    expect((await asMona.push.enable()).data).toBe('on')
    expect(await devices(ida)).toEqual([])
    expect((await devices(mona)).map((r) => r.endpoint)).toEqual([endpoint])

    // Ida's client cannot delete Mona's row, whatever it sends.
    const { error } = await ida.client.rpc('delete_push_subscription', { p_endpoint: endpoint })
    expect(error).toBeNull()
    expect(await devices(mona)).toHaveLength(1)
  })

  it('a complete member and a fresh one alike may switch it on', async () => {
    const ida = await signUpMember('Ida Fertig')
    await completeMember(ida)
    const { push } = setup(ida)
    expect((await push.enable()).data).toBe('on')
  })
})

describe('a banned member', () => {
  it('is refused like everywhere else', async () => {
    const ida = await signUpMember('Ida Gesperrt')
    const { push } = setup(ida)
    await sql('update public.accounts set banned_at = now() where id = $1', [ida.id])
    const result = await push.enable()
    expect(result.error).toBe('Dein Konto ist gesperrt. Wende dich bitte an die Organisatorin.')
    expect(await devices(ida)).toEqual([])
  })
})
