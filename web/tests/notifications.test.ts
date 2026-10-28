import { beforeAll, describe, expect, it } from 'vitest'
import { CHAT_NOTIFICATION_KINDS, NOTIFICATION_KINDS, NOTIFICATION_LABELS, createNotificationPrefs } from '@/data/notifications'
import { signUpMember, type Member } from './support/member'

/**
 * The notification toggles (#21) through the data layer the settings use.
 * supabase/tests/notification_prefs_test.sql covers the rules in full.
 */

describe('notification settings', () => {
  let ida: Member
  let berit: Member

  beforeAll(async () => {
    ida = await signUpMember('Ida Testerin')
    berit = await signUpMember('Berit Beispiel')
  })

  it('are all on until she turns one off, and stay hers', async () => {
    const mine = createNotificationPrefs(ida.client)
    expect(await mine.get()).toEqual({
      data: {
        requests: true,
        messages: true,
        accepts: true,
        feedComments: true,
        feedReplies: true,
        feedReactions: false,
        feedPollEnded: true,
        feedPinned: true,
        feedFriendPosts: false,
        orgaMail: true,
        groups: true,
        buddyReplies: true,
        birthdays: true,
        updatedAt: null,
      },
      error: null,
    })

    const changed = await mine.set({ messages: false })
    expect(changed.data).toMatchObject({ requests: true, messages: false, accepts: true, updatedAt: expect.any(String) })
    expect((await mine.get()).data).toMatchObject({ requests: true, messages: false, accepts: true })

    // A second toggle sends only its own switch: the first one stays off.
    expect((await mine.set({ accepts: false })).data).toMatchObject({ messages: false, accepts: false })

    // The Feed's switches: reactions and friends' posts start off, one toggle changes only its own.
    expect((await mine.set({ feedReactions: true, feedComments: false })).data).toMatchObject({
      feedComments: false,
      feedReplies: true,
      feedReactions: true,
      feedFriendPosts: false,
      messages: false,
    })

    // The Orga's mail switch: on until turned off, changes only itself.
    expect((await mine.set({ orgaMail: false })).data).toMatchObject({ orgaMail: false, feedReactions: true, messages: false })

    // „Nachrichten in Gruppen“ (G5): on until turned off, changes only itself.
    expect((await mine.set({ groups: false })).data).toMatchObject({ groups: false, orgaMail: false, messages: false })
    expect((await mine.set({ messages: true })).data).toMatchObject({ groups: false, messages: true })
    expect((await mine.set({ groups: true })).data).toMatchObject({ groups: true })

    // „Antworten in Buddy-Reads“ (G12): on until turned off, changes only itself.
    expect((await mine.set({ buddyReplies: false })).data).toMatchObject({ buddyReplies: false, groups: true, messages: true })
    expect((await mine.set({ buddyReplies: true })).data).toMatchObject({ buddyReplies: true })

    // „Geburtstage der Mitglieder“: on until turned off, changes only itself.
    expect((await mine.set({ birthdays: false })).data).toMatchObject({ birthdays: false, buddyReplies: true, groups: true })
    expect((await mine.set({ birthdays: true })).data).toMatchObject({ birthdays: true })

    expect((await createNotificationPrefs(berit.client).get()).data).toMatchObject({
      requests: true,
      messages: true,
      accepts: true,
    })
    // Not readable directly, not even her own.
    const raw = await ida.client.from('notification_prefs').select('*')
    expect(raw.data).toBeNull()
    expect(raw.error).not.toBeNull()
  })

  it('names the group switch like the settings do, among the chat\'s', () => {
    expect(CHAT_NOTIFICATION_KINDS).toEqual(['requests', 'messages', 'accepts', 'groups', 'buddyReplies'])
    expect(NOTIFICATION_LABELS.groups).toBe('Nachrichten in Gruppen')
  })

  it('has a label for every switch', () => {
    expect(Object.keys(NOTIFICATION_LABELS)).toEqual([...NOTIFICATION_KINDS])
  })
})
