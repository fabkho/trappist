import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import {
  ADMIN_ERROR_KEYS,
  LOG_ACTIONS,
  createAdmin,
  inviteCodeFromQuery,
  inviteLink,
  translateAdminError,
} from '@/data/admin'
import { createAuth } from '@/data/auth'
import { createChat, newClientId } from '@/data/chat'
import { createConnections } from '@/data/connections'
import { createInbox } from '@/data/inbox'
import { createMembers } from '@/data/members'
import { createSafety } from '@/data/safety'
import { createProfile } from '@/data/profile'
import { useOrgaStore } from '@/stores/orga'
import { useSessionStore } from '@/stores/session'
import { completeMember, signUpMember, type Member } from './support/member'
import { connectMembers, makeGroup } from './support/conversation'
import {
  TEST_INVITE_LABEL,
  TEST_WEEKEND_PREFIX,
  createWeekend,
  newClient,
  readMailedCode,
  sql,
  uniqueEmail,
  withHost,
} from './support/stack'
import { closeApp, launchApp, newDevice } from './support/nuxt'

/**
 * The Orga tab's data layer against the real stack (#23–#26). The organizer
 * here is an admin who never completes a profile, the way the owner's own
 * account is: every call has to work for her. Every path is covered in full by
 * supabase/tests/orga_test.sql and host_and_ban_test.sql; here each is walked
 * once from the client, with the German a screen shows.
 */

/** Makes a member an admin the way the README says: server-side, no token. */
const makeAdmin = (m: Member) => sql(`update public.accounts set role = 'admin' where id = $1`, [m.id])

const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

describe('the Orga', () => {
  let orga: Member
  let ida: Member
  let berit: Member
  let admin: ReturnType<typeof createAdmin>

  beforeAll(async () => {
    orga = await signUpMember('Orga Testerin')
    await makeAdmin(orga)
    // Like the owner's own account: an admin who never fills in a profile, not
    // even a name. The Orga area names her by her address.
    await sql('update public.profiles set name = null where id = $1', [orga.id])
    ida = await signUpMember('Ida Testerin')
    berit = await signUpMember('Berit Beispiel')
    for (const m of [ida, berit]) await completeMember(m)
    admin = createAdmin(orga.client)
  })

  it('tells the tab bar who is an admin', async () => {
    expect(await admin.myRole()).toEqual({ data: { isAdmin: true, isHost: false }, error: null })
    expect(await createAdmin(ida.client).myRole()).toEqual({ data: { isAdmin: false, isHost: false }, error: null })
  })

  it('refuses a member everything, in German', async () => {
    const member = createAdmin(ida.client)
    const refused = 'Das kann nur die Orga.'
    expect((await member.overview()).error).toBe(refused)
    expect((await member.weekends()).error).toBe(refused)
    expect((await member.invites()).error).toBe(refused)
    expect((await member.members()).error).toBe(refused)
    expect((await member.reports()).error).toBe(refused)
    expect((await member.logEntries()).error).toBe(refused)
    expect((await member.groupStats()).error).toBe(refused)
    expect((await member.ban(berit.id)).error).toBe(refused)
    expect((await member.createInvite({ label: TEST_INVITE_LABEL, maxUses: 1 })).error).toBe(refused)
  })

  it('opens on the overview, without a profile of her own', async () => {
    const { data, error } = await admin.overview()
    expect(error).toBeNull()
    expect(Object.keys(data!).sort()).toEqual([
      'birthdaysThisWeek',
      'birthdaysToday',
      'invitesActive',
      'membersBanned',
      'membersComplete',
      'membersIncomplete',
      'membersNewThisWeek',
      'nextWeekend',
      'reportsOpen',
    ])
    expect(data!.membersComplete).toBeGreaterThanOrEqual(2)
  })

  it('lists birthdays with the age she turns, and reads the date', async () => {
    // completeMember writes 15 June 1990.
    const year = new Date().getFullYear()
    const from = `${year}-06-01`
    const { data } = await admin.birthdays(from, `${year}-06-30`)
    expect(data!.find((b) => b.memberId === ida.id)).toMatchObject({
      name: 'Ida Testerin',
      birthDate: '1990-06-15',
      birthday: `${year}-06-15`,
      turning: year - 1990,
    })
    expect((await admin.birthdays(`${year}-06-30`, `${year}-06-01`)).error).toBe(
      'Bitte wähle einen Zeitraum von höchstens einem Jahr.',
    )
  })

  it('makes, changes and retires a weekend; lists who went', async () => {
    const today = new Date()
    const inAMonth = isoDay(new Date(today.getFullYear(), today.getMonth() + 1, today.getDate()))
    const location = `${TEST_WEEKEND_PREFIX} Harz`
    // What the stack holds before this test makes a weekend of its own: a new weekend gets the highest
    // number shown here + 1. It is read here rather than after the save because another test file can
    // make a weekend in between and take the next number, on the stack this suite shares.
    const beforeCreate = (await admin.weekends()).data!
    const saved = await admin.saveWeekend({ startsOn: inAMonth, endsOn: inAMonth, location, isActive: true })
    expect(saved.error).toBeNull()
    const id = saved.data!

    let list = (await admin.weekends()).data!
    expect(list.find((w) => w.id === id)).toMatchObject({ title: expect.stringMatching(/^Volume \d+$/), state: 'upcoming', attendees: 0, isActive: true })

    expect(
      (await admin.saveWeekend({ id, startsOn: inAMonth, endsOn: inAMonth, location, isActive: false }))
        .data,
    ).toBe(id)
    list = (await admin.weekends()).data!
    expect(list.find((w) => w.id === id)?.state).toBe('retired')

    expect(
      (await admin.saveWeekend({ startsOn: inAMonth, endsOn: inAMonth, location: 'X', isActive: true })).error,
    ).toBe('Der Ort braucht 2 bis 80 Zeichen.')
    // A weekend cannot end before it starts: the sentence the form shows under the end date.
    const dayBefore = isoDay(new Date(today.getFullYear(), today.getMonth() + 1, today.getDate() - 1))
    expect(
      (await admin.saveWeekend({ startsOn: inAMonth, endsOn: dayBefore, location, isActive: true })).error,
    ).toBe('Das Wochenende kann nicht vor seinem Beginn enden.')

    const [linked] = await sql<{ weekend_id: string }>(
      'select weekend_id from public.profile_weekends where profile_id = $1 limit 1',
      [ida.id],
    )
    // Volumes: a new weekend takes the next number, the Orga can change it, and a taken one is refused.
    const first = list.find((w) => w.id === id)!.volume
    expect(first).toBeGreaterThan(Math.max(0, ...beforeCreate.map((w) => w.volume ?? 0)))
    // Two numbers of this test's own: far above every weekend there is, so no other test file's weekend
    // reaches them, and a random offset so that a second checkout running this file against the same
    // stack picks its own. They go down, not up: a weekend without a number takes the highest + 1, so
    // taking the higher of the two first keeps the lower one below the highest, where the trigger cannot
    // hand it out. The other way round, the next weekend another file makes would take the number after
    // the lower one, and the save below would be refused for a number that is already taken.
    const top = Math.max(0, ...list.map((w) => w.volume ?? 0))
    const volume = top + 1001 + 2 * Math.floor(Math.random() * 500)
    const another = volume - 1
    const week = { id, startsOn: inAMonth, endsOn: inAMonth, location, isActive: false }
    expect((await admin.saveWeekend({ ...week, volume })).error).toBeNull()
    expect((await admin.weekends()).data!.find((w) => w.id === id)).toMatchObject({ volume, title: `Volume ${volume}` })
    const other = list.find((w) => w.id !== id)!
    expect((await admin.saveWeekend({ ...week, volume: other.volume })).error).toBe(
      'Diese Volume-Nummer hat schon ein anderes Wochenende. Bitte wähle eine andere.',
    )
    // A weekend with a title of its own (owner's round r10): no number, the title as typed. */
    const titled = await admin.saveWeekend({ startsOn: inAMonth, endsOn: inAMonth, location, isActive: false, title: 'Weekend London' })
    expect(titled.error).toBeNull()
    expect((await admin.weekends()).data!.find((w) => w.id === titled.data)).toMatchObject({
      volume: null,
      title: 'Weekend London',
    })
    // Both at once is the form's mistake, and the form never sends it.
    expect((await admin.saveWeekend({ startsOn: inAMonth, endsOn: inAMonth, location, isActive: false, volume: another, title: 'Beides' })).error).toBe(
      'Ein Wochenende hat entweder eine Volume-Nummer oder einen eigenen Titel.',
    )
    // Back to a Volume: the number names it again, and the title goes.
    const backAsVolume = await admin.saveWeekend({ id: titled.data!, startsOn: inAMonth, endsOn: inAMonth, location, isActive: false, volume: another })
    expect(backAsVolume.error).toBeNull()
    expect((await admin.weekends()).data!.find((w) => w.id === titled.data)).toMatchObject({
      volume: another,
      title: `Volume ${another}`,
    })
    await admin.saveWeekend({ id: titled.data!, startsOn: inAMonth, endsOn: inAMonth, location, isActive: false, title: 'Weekend London' })

    const attendees = (await admin.weekendAttendees(linked.weekend_id)).data!
    expect(attendees.find((a) => a.memberId === ida.id)).toMatchObject({ name: 'Ida Testerin', completed: true })
  })

  it('deletes a retired weekend for good: refused while active, codes and links go, the Volume is free again', async () => {
    const weekend = await createWeekend()
    // A number of its own, far above the others: parallel tests create weekends at max + 1, and one of them
    // would take the freed number between the delete and the re-create below.
    const volume = 500_000 + Math.floor(Math.random() * 400_000)
    expect((await admin.deleteWeekend(weekend)).error).toBe('Nur ein beendetes Wochenende kann gelöscht werden. Beende es zuerst.')
    expect((await createAdmin(ida.client).deleteWeekend(weekend)).error).toBe('Das kann nur die Orga.')
    await admin.createInvite({ label: TEST_INVITE_LABEL, maxUses: 2, weekendId: weekend })
    await admin.createInvite({ label: TEST_INVITE_LABEL, maxUses: 2, weekendId: weekend })
    const day = isoDay(new Date())
    await admin.saveWeekend({ id: weekend, startsOn: day, endsOn: day, location: `${TEST_WEEKEND_PREFIX} Harz`, isActive: false, volume })
    expect((await admin.weekendDeleteImpact(weekend)).data).toEqual({ volume, inviteCodes: 2, members: 0, isActive: false })

    expect(await admin.deleteWeekend(weekend)).toEqual({ error: null })
    expect((await admin.weekends()).data!.some((w) => w.id === weekend)).toBe(false)
    expect((await admin.weekendDeleteImpact(weekend)).error).toBe('Dieses Wochenende gibt es nicht mehr.')
    expect((await admin.invites()).data!.some((i) => i.weekendId === weekend)).toBe(false)
    const log = (await admin.logEntries({ limit: 50 })).data!
    expect(log.find((l) => l.action === 'weekend_deleted' && l.targetId === weekend)).toMatchObject({ targetLabel: `Volume ${volume}` })

    const again = await admin.saveWeekend({ startsOn: day, endsOn: day, location: `${TEST_WEEKEND_PREFIX} Harz`, isActive: true, volume })
    expect(again.error).toBeNull()
    // Leave no far-off Volume behind: it would move every later max + 1.
    const recreated = (await admin.weekends()).data!.find((w) => w.volume === volume)!
    await admin.saveWeekend({ id: recreated.id, startsOn: day, endsOn: day, location: `${TEST_WEEKEND_PREFIX} Harz`, isActive: false, volume })
    expect(await admin.deleteWeekend(recreated.id)).toEqual({ error: null })
  })

  it('defaults a titled weekend\'s invite code to its title, upper-cased and without blanks or umlauts', async () => {
    const weekend = (await admin.saveWeekend({
      startsOn: isoDay(new Date()),
      endsOn: isoDay(new Date()),
      location: `${TEST_WEEKEND_PREFIX} London`,
      isActive: false,
      title: 'Wälder & Seen',
    })).data!
    const first = await admin.createInvite({ label: TEST_INVITE_LABEL, maxUses: 2, weekendId: weekend })
    expect(first.data!.code).toBe('WAELDERSEEN')
    const second = await admin.createInvite({ label: TEST_INVITE_LABEL, maxUses: 2, weekendId: weekend })
    expect(second.data!.code).toBe('WAELDERSEEN-2')
    // The label and the Orga's invite list name it as it reads.
    expect((await admin.invites()).data!.find((i) => i.code === first.data!.code)!.weekendTitle).toBe('Wälder & Seen')
    // A title that cannot read as a code: the weekend falls back to WEEKEND.
    const short = (await admin.saveWeekend({
      startsOn: isoDay(new Date()),
      endsOn: isoDay(new Date()),
      location: `${TEST_WEEKEND_PREFIX} Es`,
      isActive: false,
      title: 'Es',
    })).data!
    expect((await admin.createInvite({ label: TEST_INVITE_LABEL, maxUses: 2, weekendId: short })).data!.code).toBe('WEEKEND')
    expect((await admin.saveWeekend({ id: short, startsOn: isoDay(new Date()), endsOn: isoDay(new Date()), location: `${TEST_WEEKEND_PREFIX} Es`, isActive: false, title: 'Kurz' })).error).toBeNull()
  })

  it('defaults a weekend\'s invite code to its Volume: VOLUME<n>, a suffix when taken, her own code wins', async () => {
    const weekend = await createWeekend()
    const volume = (await admin.weekends()).data!.find((w) => w.id === weekend)!.volume
    const first = await admin.createInvite({ label: TEST_INVITE_LABEL, maxUses: 2, weekendId: weekend })
    expect(first.data!.code).toBe(`VOLUME${volume}`)
    const second = await admin.createInvite({ label: TEST_INVITE_LABEL, maxUses: 2, weekendId: weekend })
    expect(second.data!.code).toBe(`VOLUME${volume}-2`)
    const own = await admin.createInvite({ label: TEST_INVITE_LABEL, maxUses: 2, weekendId: weekend, code: `vitest-${volume}` })
    expect(own.data!.code).toBe(`VITEST-${volume}`)
  })

  it('makes a readable invite code, shows who joined with it, and revokes it', async () => {
    const made = await admin.createInvite({ label: TEST_INVITE_LABEL, maxUses: 3 })
    expect(made.error).toBeNull()
    expect(made.data!.code).toMatch(/^VITEST\d{2}(-\d+)?$/)

    // Somebody signs up with it, the way the QR's link prefills it.
    const link = inviteLink(made.data!.code, 'https://trappist.app/')
    expect(link).toBe(`https://trappist.app/sign-in?code=${made.data!.code}`)
    expect(inviteCodeFromQuery(new URL(link).search)).toBe(made.data!.code)
    const email = uniqueEmail('qr')
    const client = newClient()
    const auth = createAuth(client)
    expect(
      await auth.requestSignUpCode({ email, inviteCode: inviteCodeFromQuery(new URL(link).search)!, acceptedTerms: true }),
    ).toEqual({ error: null })
    expect(await auth.verifyCode(email, await readMailedCode(email))).toEqual({ error: null })

    const detail = (await admin.invite(made.data!.id)).data!
    expect(detail).toMatchObject({ code: made.data!.code, uses: 1, remaining: 2, state: 'active', label: TEST_INVITE_LABEL })
    expect(detail.joined.map((j) => j.email)).toEqual([email])
    expect(detail.createdByName).toBe(orga.email)

    expect(await admin.revokeInvite(made.data!.id)).toEqual({ error: null })
    expect((await admin.invites()).data!.find((i) => i.id === made.data!.id)?.state).toBe('revoked')
    const late = uniqueEmail('late')
    expect(
      (await createAuth(newClient()).requestSignUpCode({ email: late, inviteCode: made.data!.code, acceptedTerms: true }))
        .error,
    ).toBe('Diesen Einladungscode kennen wir nicht.')

    expect((await admin.createInvite({ label: TEST_INVITE_LABEL, maxUses: 1, code: made.data!.code })).error).toBe(
      'Diesen Code gibt es schon. Bitte wähle einen anderen.',
    )
    expect((await admin.createInvite({ label: TEST_INVITE_LABEL, maxUses: 0 })).error).toBe(
      'Ein Code gilt für 1 bis 1000 Anmeldungen.',
    )
  })

  it('makes a code for a weekend that brings the weekend along, and names who redeemed it', async () => {
    const weekend = await createWeekend()
    const made = await admin.createInvite({ label: TEST_INVITE_LABEL, maxUses: 5, weekendId: weekend })
    expect(made.error).toBeNull()

    // Somebody new signs up with it: the weekend is hers from the start.
    const email = uniqueEmail('wkcode')
    const client = newClient()
    const auth = createAuth(client)
    expect(await auth.requestSignUpCode({ email, inviteCode: made.data!.code, acceptedTerms: true })).toEqual({ error: null })
    expect(await auth.verifyCode(email, await readMailedCode(email))).toEqual({ error: null })
    const own = (await createProfile(client).getOwnProfile()).data!
    expect(own.weekendIds).toEqual([weekend])

    // Somebody already in redeems it from her profile.
    const redeemed = await createProfile(berit.client).redeemInvite(made.data!.code)
    expect(redeemed.data?.id).toBe(weekend)

    const detail = (await admin.invite(made.data!.id)).data!
    expect(detail).toMatchObject({ uses: 2, weekendId: weekend })
    expect(detail.joined.map((j) => j.email)).toEqual([email])
    expect(detail.redeemed.map((j) => j.memberId)).toEqual([berit.id])
  })

  it('adds and removes a weekend on a member, and the Protokoll says so', async () => {
    const weekend = await createWeekend()
    const before = (await admin.member(ida.id)).data!
    expect(before.weekends.some((w) => w.id === weekend)).toBe(false)

    expect(await admin.addMemberWeekend(ida.id, weekend)).toEqual({ error: null })
    const added = (await admin.member(ida.id)).data!
    expect(added.weekends.find((w) => w.id === weekend)).toMatchObject({
      startsOn: '2026-05-01',
      endsOn: '2026-05-03',
      isActive: true,
    })
    // Again: nothing changes, nothing is refused.
    expect(await admin.addMemberWeekend(ida.id, weekend)).toEqual({ error: null })

    expect(await admin.removeMemberWeekend(ida.id, weekend)).toEqual({ error: null })
    expect((await admin.member(ida.id)).data!.weekends.some((w) => w.id === weekend)).toBe(false)

    const log = (await admin.logEntries({ limit: 50 })).data!.filter((l) => l.actorId === orga.id)
    const added_ = log.find((l) => l.action === 'member_weekend_added' && l.detail.weekend_id === weekend)
    const removed = log.find((l) => l.action === 'member_weekend_removed' && l.detail.weekend_id === weekend)
    expect(added_).toMatchObject({ targetId: ida.id, targetLabel: 'Ida Testerin' })
    expect(String(added_!.detail.weekend_title)).toMatch(/^Volume \d+$/)
    expect(removed).toMatchObject({ targetId: ida.id })
    expect(log.filter((l) => l.action === 'member_weekend_added' && l.detail.weekend_id === weekend)).toHaveLength(1)

    const retired = await createWeekend({ active: false })
    expect((await admin.addMemberWeekend(ida.id, retired)).error).toBe('Dieses Wochenende gibt es nicht mehr.')
    // A member cannot do it, not even for herself.
    expect((await createAdmin(ida.client).addMemberWeekend(ida.id, weekend)).error).toBe('Das kann nur die Orga.')
    expect((await createAdmin(ida.client).removeMemberWeekend(ida.id, weekend)).error).toBe('Das kann nur die Orga.')
  })

  it('finds members and shows one with her account facts', async () => {
    const found = (await admin.members({ search: 'Berit Beispiel' })).data!
    expect(found.find((m) => m.id === berit.id)).toMatchObject({
      email: berit.email,
      role: 'member',
      completed: true,
      banned: false,
      isHost: false,
    })
    expect((await admin.members({ filter: 'admin' })).data!.some((m) => m.id === orga.id)).toBe(true)

    const one = (await admin.member(berit.id)).data!
    expect(one).toMatchObject({
      email: berit.email,
      name: 'Berit Beispiel',
      birthDate: '1990-06-15',
      completed: true,
      banned: false,
      reports: 0,
    })
    expect(one.invite?.code).toMatch(/^VITEST/)
  })

  it('narrows the member list by banned, not finished and Orga, and finds one by name', async () => {
    const unfinished = await signUpMember('Uta Unfertig')
    const banned = await signUpMember('Bente Gesperrt')
    await completeMember(banned)
    expect(await admin.ban(banned.id, 'Test der Liste')).toEqual({ error: null })

    const ids = async (filter: 'all' | 'banned' | 'incomplete' | 'admin', search: string | null = null) =>
      ((await admin.members({ filter, search })).data ?? []).map((m) => m.id)

    expect(await ids('banned')).toContain(banned.id)
    expect(await ids('banned')).not.toContain(unfinished.id)
    expect(await ids('incomplete')).toContain(unfinished.id)
    expect(await ids('incomplete')).not.toContain(banned.id)
    expect(await ids('admin')).toContain(orga.id)
    expect(await ids('admin')).not.toContain(unfinished.id)

    // A search narrows within a filter, and by name.
    expect(await ids('all', 'Uta Unfertig')).toEqual([unfinished.id])
    expect(await ids('incomplete', 'Bente Gesperrt')).toEqual([])
    expect((await admin.members({ filter: 'incomplete', search: 'Uta Unfertig' })).data![0]).toMatchObject({
      completed: false,
      banned: false,
      role: 'member',
    })
  })

  it('counts accepted connections per member, filters by none or one, and lists them on the member', async () => {
    const [alma, bea, cora] = [await signUpMember('Alma Verbunden'), await signUpMember('Bea Verbunden'), await signUpMember('Cora Allein')]
    for (const m of [alma, bea, cora]) await completeMember(m)
    await connectMembers(alma, bea)
    // A request that is still open does not count, for either side.
    const asked = await createConnections(cora.client).request(alma.id)
    expect(asked.error).toBeNull()

    const rows = async (filter: 'all' | 'alone' | 'single') => (await admin.members({ filter })).data ?? []
    const count = async (m: Member) => (await rows('all')).find((r) => r.id === m.id)?.connectionCount
    expect(await count(alma)).toBe(1)
    expect(await count(bea)).toBe(1)
    expect(await count(cora)).toBe(0)

    expect((await rows('alone')).map((r) => r.id)).toContain(cora.id)
    expect((await rows('alone')).map((r) => r.id)).not.toContain(alma.id)
    expect((await rows('single')).map((r) => r.id)).toEqual(expect.arrayContaining([alma.id, bea.id]))
    expect((await rows('single')).map((r) => r.id)).not.toContain(cora.id)

    const detail = (await admin.member(alma.id)).data!
    expect(detail.connections).toHaveLength(1)
    expect(detail.connections[0]).toMatchObject({ id: bea.id, name: 'Bea Verbunden' })
    expect(Number.isNaN(Date.parse(detail.connections[0]!.since))).toBe(false)
    expect(Array.isArray(detail.connections[0]!.sharedVolumes)).toBe(true)
    expect((await admin.member(cora.id)).data!.connections).toEqual([])
  })

  it('reads a report without its chat and resolves it', async () => {
    const conversation = await connectMembers(ida, berit)
    await createChat(berit.client).send(conversation, 'Etwas Privates', newClientId())
    expect(await createSafety(ida.client).report(berit.id, {
        reason: 'belaestigung',
        note: 'Bitte schau es dir an.',
        conversationId: conversation,
      })).toEqual({
      error: null,
    })

    const queue = (await admin.reports()).data!
    const report = queue.find((r) => r.reporter?.id === ida.id && r.reported.id === berit.id)!
    expect(report).toMatchObject({ reason: 'belaestigung', fromChat: true, resolvedAt: null })

    const detail = (await admin.report(report.id)).data!
    expect(detail).toMatchObject({ note: 'Bitte schau es dir an.', fromChat: true, reportedReports: 1 })
    expect(JSON.stringify(detail)).not.toContain('Etwas Privates')
    expect((await createChat(orga.client).messages(conversation)).error).toBe(
      'Dieses Gespräch ist gerade nicht verfügbar.',
    )

    expect(await admin.resolveReport(report.id)).toEqual({ error: null })
    expect((await admin.reports()).data!.some((r) => r.id === report.id)).toBe(false)
    expect((await admin.reports({ includeResolved: true })).data!.find((r) => r.id === report.id)?.resolvedByName).toBe(
      orga.email,
    )
  })

  it('reads one reported group message as an excerpt, hides it and shows it again (D7)', async () => {
    const [dora, emil, fritz] = [await signUpMember('Dora Gruppe'), await signUpMember('Emil Gruppe'), await signUpMember('Fritz Gruppe')]
    for (const m of [dora, emil, fritz]) await completeMember(m)
    await connectMembers(dora, emil)
    await connectMembers(dora, fritz)
    const group = await makeGroup(dora, [emil, fritz], 'Lesekreis')
    const sent = await createChat(emil.client).send(group, 'Das gehört nicht hierher.', newClientId())
    await createChat(fritz.client).send(group, 'Eine ganz andere Zeile.', newClientId())
    const messageId = sent.data!.id

    expect(await createSafety(dora.client).reportMessage(messageId, { reason: 'unangemessen', note: 'Bitte ansehen.' })).toEqual({ error: null })

    const row = (await admin.reports()).data!.find((r) => r.reporter?.id === dora.id && r.reported.id === emil.id)!
    expect(row).toMatchObject({ reason: 'unangemessen', fromMessage: true, fromPost: false, fromComment: false, resolvedAt: null })
    const detail = (await admin.report(row.id)).data!
    expect(detail).toMatchObject({ fromMessage: true, note: 'Bitte ansehen.' })
    expect(detail.message).toEqual({
      id: messageId,
      excerpt: 'Das gehört nicht hierher.',
      fromBuddyRead: false,
      createdAt: expect.any(String),
      hidden: false,
      deleted: false,
    })
    // Nothing else of the group reaches her: not the other line, not a member, and she cannot open it.
    expect(JSON.stringify(detail)).not.toContain('Eine ganz andere Zeile')
    expect(JSON.stringify(detail)).not.toContain('Fritz')
    expect(JSON.stringify(detail)).not.toContain('Lesekreis')
    expect((await createChat(orga.client).messages(group)).error).toBe('Dieses Gespräch ist gerade nicht verfügbar.')

    // A member cannot hide it; the Orga can, and everybody but its author reads it blank.
    expect((await createAdmin(dora.client).hideMessage(messageId)).error).not.toBeNull()
    expect(await admin.hideMessage(messageId)).toEqual({ error: null })
    expect((await admin.report(row.id)).data!.message).toMatchObject({ hidden: true })
    const read = async (viewer: Member) => (await createChat(viewer.client).messages(group)).data!.messages.find((m) => m.id === messageId)!
    expect(await read(fritz)).toMatchObject({ hidden: true, body: '', kind: 'text' })
    expect(await read(emil)).toMatchObject({ hidden: true, body: 'Das gehört nicht hierher.' })

    expect(await admin.unhideMessage(messageId)).toEqual({ error: null })
    expect(await read(fritz)).toMatchObject({ hidden: false, body: 'Das gehört nicht hierher.' })

    const log = (await admin.logEntries({ limit: 200 })).data!.filter((l) => l.targetId === messageId)
    expect(log.map((l) => l.action).sort()).toEqual(['message_hidden', 'message_unhidden'])
    expect(log[0]).toMatchObject({ targetLabel: 'Emil Gruppe', detail: {} })
    expect(JSON.stringify(log)).not.toContain('Lesekreis')
  })

  it('reads the numbers about groups and communities: counts only', async () => {
    const { data, error } = await admin.groupStats()
    expect(error).toBeNull()
    expect(Object.keys(data!).sort()).toEqual([
      'buddyReadsFinished',
      'buddyReadsStarted',
      'communities',
      'communitiesLast30Days',
      'communityMembers',
      'groups',
      'groupsLast30Days',
    ])
    for (const n of Object.values(data!)) expect(Number.isInteger(n)).toBe(true)
    // The group of the test above exists, so at least one is counted, and the 30 days are a part of them.
    expect(data!.groups).toBeGreaterThanOrEqual(1)
    expect(data!.groupsLast30Days).toBeLessThanOrEqual(data!.groups)
    expect(data!.communitiesLast30Days).toBeLessThanOrEqual(data!.communities)
    expect(data!.buddyReadsFinished).toBeLessThanOrEqual(data!.buddyReadsStarted)
  })

  it('bans and unbans, and keeps the Protokoll', async () => {
    expect(await admin.ban(berit.id, 'Test')).toEqual({ error: null })
    expect((await createMembers(ida.client).getMemberProfile(berit.id)).error).toBe(
      'Dieses Profil ist gerade nicht zu sehen.',
    )
    expect((await admin.member(berit.id)).data).toMatchObject({ banned: true, banReason: 'Test', bannedByName: orga.email })
    expect((await admin.ban(orga.id)).error).toBe('Du kannst dich nicht selbst sperren.')

    expect(await admin.unban(berit.id)).toEqual({ error: null })
    expect((await createMembers(ida.client).getMemberProfile(berit.id)).error).toBeNull()

    const log = (await admin.logEntries({ limit: 200 })).data!
    const mine = log.filter((l) => l.actorId === orga.id)
    expect(mine.map((l) => l.action)).toEqual(
      expect.arrayContaining(['weekend_created', 'weekend_retired', 'invite_created', 'invite_revoked',
                              'report_resolved', 'member_banned', 'member_unbanned']),
    )
    expect(mine.every((l) => l.actorName === orga.email)).toBe(true)
    expect(mine.find((l) => l.action === 'member_banned')).toMatchObject({ targetId: berit.id, targetLabel: 'Berit Beispiel' })
    const older = (await admin.logEntries({ limit: 1, before: mine[0].at })).data!
    expect(older.every((l) => l.at < mine[0].at)).toBe(true)
  })

  it('has a German sentence for every refusal', () => {
    for (const key of ADMIN_ERROR_KEYS) {
      expect(translateAdminError(key)).not.toBe('Da ist etwas schiefgegangen. Bitte versuch es noch einmal.')
    }
    expect(LOG_ACTIONS).toHaveLength(31)
  })
})

/**
 * The host (Gastgeberin) is made server-side (README), and she is one of a
 * kind: `accounts_one_host` allows a single account to be her, so a window that
 * moves her has to be exclusive. `withHost` runs each of these tests behind the
 * host lock, which is also what keeps `profile.test.ts` — the other file that
 * makes a member of its own the host, in parallel against the one stack — out of
 * the way, and gives the seeded host back in a `finally` (issue #99).
 */
describe('the host', () => {
  let nina: Member
  let olga: Member
  let ida: Member

  beforeAll(async () => {
    nina = await signUpMember('Nina Gastgeberin')
    olga = await signUpMember('Olga Orga')
    ida = await signUpMember('Ida Testerin')
    for (const m of [nina, olga, ida]) await completeMember(m)
    await makeAdmin(nina)
    await makeAdmin(olga)
  })

  it('is shown to members as the Gastgeberin', async () => {
    await withHost(nina.id, async () => {
      const map = (await createMembers(ida.client).listMapMembers()).data!
      expect(map.find((m) => m.id === nina.id)?.isHost).toBe(true)
      expect(map.find((m) => m.id === olga.id)?.isHost).toBe(false)
      expect((await createMembers(ida.client).getMemberProfile(nina.id)).data?.isHost).toBe(true)
      expect(await createAdmin(nina.client).myRole()).toEqual({ data: { isAdmin: true, isHost: true }, error: null })
    })
  })

  it('writes to a member without a connection, and the member answers', async () => {
    await withHost(nina.id, async () => {
      const opened = await createChat(nina.client).hostOpen(ida.id)
      expect(opened.error).toBeNull()
      expect((await createChat(nina.client).hostOpen(ida.id)).data).toBe(opened.data)

      expect((await createChat(nina.client).send(opened.data!, 'Alles Gute zum Geburtstag!', newClientId())).error).toBeNull()

      const inbox = (await createInbox(ida.client).inbox()).data!
      const row = inbox.conversations.find((c) => c.conversationId === opened.data)!
      expect(row).toMatchObject({ memberId: nina.id, name: 'Nina Gastgeberin', isHost: true, departed: false, unread: 1 })
      expect((await createChat(ida.client).info(opened.data!)).data).toMatchObject({ isHost: true, departed: false })
      expect((await createInbox(ida.client).conversationWith(nina.id)).data).toBe(opened.data)

      const page = (await createChat(ida.client).messages(opened.data!)).data!.messages
      expect(page.some((m) => m.kind === 'system' && m.body === 'host_opened')).toBe(true)
      expect((await createChat(ida.client).send(opened.data!, 'Danke!', newClientId())).error).toBeNull()
    })
  })

  it('is the only one who can', async () => {
    await withHost(nina.id, async () => {
      expect((await createChat(olga.client).hostOpen(ida.id)).error).toBe(
        'Nur die Gastgeberin kann ein Gespräch ohne Verbindung beginnen.',
      )
      expect((await createChat(ida.client).hostOpen(olga.id)).error).toBe(
        'Nur die Gastgeberin kann ein Gespräch ohne Verbindung beginnen.',
      )
    })
  })

  it('can be blocked like anybody', async () => {
    await withHost(nina.id, async () => {
      expect(await createSafety(ida.client).block(nina.id)).toEqual({ error: null })
      expect((await createChat(nina.client).hostOpen(ida.id)).error).toBe('Diesem Mitglied kannst du gerade nicht schreiben.')
      expect(await createSafety(ida.client).unblock(nina.id)).toEqual({ error: null })
    })
  })

  it('cannot be banned', async () => {
    await withHost(nina.id, async () => {
      expect((await createAdmin(olga.client).ban(nina.id)).error).toBe('Die Gastgeberin kann nicht gesperrt werden.')
    })
  })
})

/**
 * "Neu diese Woche" on the Übersicht (issue #48): the figure beside "Mitglieder" is the
 * database's (`admin_overview`, walked in full by supabase/tests/orga_test.sql), the names under
 * it and the list behind it are the store's. All three count complete profiles, so the tile can
 * never be the larger figure and the number matches what its link shows.
 */
describe('"Neu diese Woche" on the Übersicht', () => {
  afterEach(closeApp)

  it('counts and names complete profiles only, like the Mitglieder view behind it', async () => {
    const org = await signUpMember('Orga Ohne Profil')
    await makeAdmin(org)
    const finished = await signUpMember('Fertig Diese Woche')
    await completeMember(finished)
    // Signs up with an invite code and stops in the wizard: an account of this week, not a member.
    const running = await signUpMember('Noch Im Wizard')

    launchApp(newDevice(), { backend: org.client })
    useSessionStore().user = { id: org.id } as never
    const store = useOrgaStore()
    await store.ensureRole()
    await store.loadOverview()

    const named = store.newMembers.map((m) => m.id)
    expect(named).toContain(finished.id)
    expect(named).not.toContain(running.id)
    expect(named).not.toContain(org.id)
    expect(store.overview!.membersNewThisWeek).toBeLessThanOrEqual(store.overview!.membersComplete)

    store.view = 'neu'
    await store.loadMembers()
    const listed = store.members.map((m) => m.id)
    expect(listed).toContain(finished.id)
    expect(listed).not.toContain(running.id)
  })
})
