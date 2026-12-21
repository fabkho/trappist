import { afterEach, describe, expect, it, vi } from 'vitest'
import { createNotificationPrefs } from '@/data/notifications'
import { useSessionStore } from '@/stores/session'
import { useSettingsStore } from '@/stores/settings'
import { signUpMember, type Member } from './support/member'
import { closeApp, launchApp, newDevice } from './support/nuxt'
import { sql, withHost } from './support/stack'

/**
 * A switch in Einstellungen is optimistic (stores/settings.ts): it flips at once,
 * and when the database does not take it, it goes back to where the database has
 * it and says so. The refusal is made by the phone losing its connection: the
 * client's calls fail the way a dropped request does.
 */

/** The store, with `member` signed in and every call to the backend failing from now on if `offline`. */
function settingsFor(member: Member) {
  launchApp(newDevice(), { backend: member.client })
  useSessionStore().user = { id: member.id } as never
  return useSettingsStore()
}

const offline = (member: Member) => {
  const refused = { data: null, error: { message: 'TypeError: Failed to fetch', details: '', hint: '', code: '' } }
  // What `rpc()` hands back: awaitable, and with `.single()` for the calls that ask for one row.
  const call = { single: async () => refused, then: (resolve: (value: typeof refused) => unknown) => resolve(refused) }
  return vi.spyOn(member.client, 'rpc').mockReturnValue(call as never)
}

describe('a notification switch', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    closeApp()
  })

  it('flips at once, and stays flipped once the database has it', async () => {
    const ida = await signUpMember('Ida Schalter')
    const settings = settingsFor(ida)
    await settings.loadPrefs()
    expect(settings.prefs).toMatchObject({ requests: true, messages: true, accepts: true })

    const saving = settings.setPref('messages', false)
    expect(settings.prefs?.messages).toBe(false)
    await saving
    expect(settings.prefFailed).toBeNull()
    expect((await createNotificationPrefs(ida.client).get()).data).toMatchObject({ messages: false, requests: true })
  })

  it('that cannot be saved goes back, and says which one', async () => {
    const ida = await signUpMember('Ida Offline')
    const settings = settingsFor(ida)
    await settings.loadPrefs()

    offline(ida)
    const saving = settings.setPref('requests', false)
    expect(settings.prefs?.requests).toBe(false)
    await saving
    expect(settings.prefs?.requests).toBe(true)
    expect(settings.prefFailed).toBe('requests')

    // The database never heard of it.
    vi.restoreAllMocks()
    expect((await createNotificationPrefs(ida.client).get()).data).toMatchObject({ requests: true })
  })
})

describe('"Für Mitglieder sichtbar"', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    closeApp()
  })

  it('that cannot be saved goes back with its sentence, and the database still shows her', async () => {
    const fabi = await signUpMember('Fabi Sichtbar')
    const settings = settingsFor(fabi)
    await settings.loadHidden()
    expect(settings.hidden).toBe(false)

    offline(fabi)
    const saving = settings.setVisible(false)
    expect(settings.hidden).toBe(true)
    await saving
    expect(settings.hidden).toBe(false)
    expect(settings.hiddenError).toBe('Keine Verbindung. Bitte versuch es noch einmal, wenn du wieder online bist.')

    const [row] = await sql<{ hidden: boolean }>('select hidden from public.accounts where id = $1', [fabi.id])
    expect(row.hidden).toBe(false)
  })

  it('hides and shows her again when the database takes it', async () => {
    const fabi = await signUpMember('Fabi Verborgen')
    const settings = settingsFor(fabi)
    await settings.loadHidden()
    expect(settings.hidden).toBe(false)

    await settings.setVisible(false)
    expect(settings.hidden).toBe(true)
    expect(settings.hiddenError).toBeNull()
    await settings.setVisible(true)
    expect(settings.hidden).toBe(false)
  })

  it('lets the host hide and show herself too', async () => {
    const nina = await signUpMember('Nina Sichtbar')
    await sql(`update public.accounts set role = 'admin' where id = $1`, [nina.id])
    await withHost(nina.id, async () => {
      const settings = settingsFor(nina)
      await settings.loadHidden()
      expect(settings.hidden).toBe(false)

      await settings.setVisible(false)
      expect(settings.hidden).toBe(true)
      expect(settings.hiddenError).toBeNull()
      await settings.setVisible(true)
      expect(settings.hidden).toBe(false)
    })
  })
})

describe('„In Vorschlägen erscheinen“', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    closeApp()
  })

  const stored = async (m: Member) =>
    (await sql<{ in_suggestions: boolean }>('select in_suggestions from public.accounts where id = $1', [m.id]))[0]!.in_suggestions

  it('starts on, and switches off and on again when the database takes it', async () => {
    const ida = await signUpMember('Ida Vorschlag')
    const settings = settingsFor(ida)
    await settings.loadInSuggestions()
    expect(settings.inSuggestions).toBe(true)

    const saving = settings.setInSuggestions(false)
    expect(settings.inSuggestions).toBe(false)
    await saving
    expect(settings.inSuggestionsError).toBeNull()
    expect(await stored(ida)).toBe(false)

    await settings.setInSuggestions(true)
    expect(settings.inSuggestions).toBe(true)
    expect(await stored(ida)).toBe(true)
  })

  it('that cannot be saved goes back and says so, and the database still has it on', async () => {
    const ida = await signUpMember('Ida Ohne Netz')
    const settings = settingsFor(ida)
    await settings.loadInSuggestions()

    offline(ida)
    const saving = settings.setInSuggestions(false)
    expect(settings.inSuggestions).toBe(false)
    await saving
    expect(settings.inSuggestions).toBe(true)
    expect(settings.inSuggestionsError).toBe('„In Vorschlägen erscheinen“ konnte nicht gespeichert werden. Bitte versuch es noch einmal.')
    expect(await stored(ida)).toBe(true)
  })
})

describe('deleting her account and what the device kept for her', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    closeApp()
  })

  function settingsOn(device: ReturnType<typeof newDevice>, member: Member) {
    launchApp(device, { backend: member.client })
    useSessionStore().user = { id: member.id } as never
    return useSettingsStore()
  }

  function seedKeys(device: ReturnType<typeof newDevice>, ida: string, berit: string) {
    const keys = [
      `trappist:feature-intro:2026-12:${ida}`,
      `trappist:communities:visited:${ida}`,
      `trappist:feed:pinned-seen:${ida}`,
      `trappist:feed:visibility:${ida}`,
      `trappist.chatQueue.${ida}`,
      `trappist.wizardDraft.${ida}`,
    ]
    for (const key of keys) device.localStorage.setItem(key, 'x')
    device.localStorage.setItem(`trappist:feature-intro:2026-12:${berit}`, 'x')
    device.localStorage.setItem('trappist:whats-new', '1.35.1')
    return keys
  }

  it('keeps her keys on the device when deletion fails', async () => {
    const ida = await signUpMember('Ida Löschfehler')
    const device = newDevice()
    const settings = settingsOn(device, ida)
    const keys = seedKeys(device, ida.id, '22222222-2222-4222-8222-222222222222')

    offline(ida)
    expect(await settings.deleteAccount()).toBe(false)
    expect(settings.farewell).toBe(false)
    for (const key of keys) expect(device.localStorage.getItem(key)).toBe('x')
    expect(device.localStorage.getItem('trappist:whats-new')).toBe('1.35.1')
  })

  it('removes only her keys once deletion succeeds', async () => {
    const ida = await signUpMember('Ida Gelöscht')
    const berit = '22222222-2222-4222-8222-222222222222'
    const device = newDevice()
    const settings = settingsOn(device, ida)
    const keys = seedKeys(device, ida.id, berit)

    expect(await settings.deleteAccount()).toBe(true)
    for (const key of keys) expect(device.localStorage.getItem(key)).toBeNull()
    expect(device.localStorage.getItem(`trappist:feature-intro:2026-12:${berit}`)).toBe('x')
    expect(device.localStorage.getItem('trappist:whats-new')).toBe('1.35.1')
  })
})
