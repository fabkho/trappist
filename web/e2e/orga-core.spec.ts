import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { createAdmin } from '../app/data/admin'
import { ACCOUNT_BANNED, createAuth } from '../app/data/auth'
import { createChat, newClientId } from '../app/data/chat'
import { createMembers } from '../app/data/members'
import { createSafety } from '../app/data/safety'
import { connectMembers } from '../tests/support/conversation'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { emailCooldown, mailCount, newClient, readMailedCode, sleep, sql, TEST_OPTION_PREFIX } from '../tests/support/stack'
import { signInWithSession } from './support/session'

/**
 * The Orga tab's core (spec 4.6; #23 entry, #25, #26): the 4th tab and its
 * guard, the Übersicht, Mitglieder, the ban, Meldungen and the Protokoll, as the
 * seeded organizers use it: Nina (`nina@trappist.local`, admin and host) and
 * the owner's admin account without a profile (`orga@trappist.local`). Both
 * sign in once for the whole file, by mailed code; another checkout may sign
 * them in at the same moment, so a refused or replaced code is waited out and
 * tried again. Everything that changes something is done to fresh fixture
 * members, so the seed stays as it is; the Protokoll lines Nina writes about
 * them are removed afterwards (the sweep only knows the fixtures' own lines).
 *
 * Six journeys: no Orga for a member, an admin without a profile landing on the Übersicht, a
 * ban, a report, the Protokoll that tells of both, and Profil-Auswahl (a new genre a member then
 * picks in Profil bearbeiten; removing it asks first, and she keeps it). The options it adds carry
 * TEST_OPTION_PREFIX and are swept after the run. The overview's counts, the member
 * list's search and filters and "the host cannot be banned" are rules (tests/admin.test.ts).
 */

const NINA_EMAIL = 'nina@trappist.local'
const ORGA_EMAIL = 'orga@trappist.local'

test.describe.configure({ mode: 'serial' })

/** Letters only: a name the wizard's rules accept, unique to this run. */
const tag = () =>
  randomUUID()
    .replace(/[^a-f]/g, '')
    .slice(0, 6)
    .replace(/^./, (c) => c.toUpperCase())
    .padEnd(4, 'x')

/** Signs a seeded account in through the data layer and the mailed code, as a Member for `signInWithSession`. */
async function signInSeeded(email: string): Promise<Member> {
  for (let attempt = 1; ; attempt++) {
    try {
      await emailCooldown()
      const client = newClient()
      const auth = createAuth(client)
      const before = await mailCount(email)
      const sent = await auth.requestCode(email)
      if (sent.kind !== 'sent') throw new Error(`No code for ${email}: ${JSON.stringify(sent)}`)
      for (let i = 0; i < 50 && (await mailCount(email)) === before; i++) await sleep(200)
      const verified = await auth.verifyCode(email, await readMailedCode(email))
      if (verified.error) throw new Error(`Code for ${email} refused: ${verified.error}`)
      const { data } = await client.auth.getUser()
      if (!data.user) throw new Error(`No user for ${email}`)
      return { email, name: email, id: data.user.id, client }
    } catch (error) {
      if (attempt >= 6) throw error
      await sleep(2_000 + Math.random() * 4_000)
    }
  }
}

let nina: Member
let orgaAdmin: Member
/** A plain member, used where any complete member does: the stack limits sign-ups per five minutes. */
let mona: Member
/** Members and reports the Protokoll lines are about; their lines go in `afterAll`. */
const touched: string[] = []

test.beforeAll(async () => {
  test.setTimeout(120_000)
  nina = await signInSeeded(NINA_EMAIL)
  orgaAdmin = await signInSeeded(ORGA_EMAIL)
  mona = await freshMember('Mona')
})

test.afterAll(async () => {
  if (touched.length) await sql('delete from public.admin_log where target_id = any($1::uuid[])', [touched])
})

/** A complete fixture member with a name of her own. */
async function freshMember(first: string): Promise<Member> {
  const m = await signUpMember(`${first} ${tag()}`)
  await completeMember(m)
  return m
}

test('a member has three tabs, and /orga leads her to Karte', async ({ page }) => {
  await signInWithSession(page, mona)
  await page.goto('/karte')
  await expect(page.getByTestId('tabs.profil')).toBeVisible()
  await expect(page.getByTestId('tabs.orga')).toHaveCount(0)

  await page.goto('/orga')
  await expect(page).toHaveURL(/\/karte$/)
  await page.goto('/orga/mitglieder')
  await expect(page).toHaveURL(/\/karte$/)
  await expect(page.getByTestId('orga.screen')).toHaveCount(0)
})

test('an admin without a profile opens on the Übersicht, not the wizard', async ({ page }) => {
  await signInWithSession(page, orgaAdmin)
  await page.goto('/')
  await expect(page).toHaveURL(/\/orga$/)
  await expect(page.getByTestId('orga.screen')).toHaveAttribute('data-status', 'ready')
  await expect(page.getByTestId('tabs.orga')).toHaveAttribute('aria-current', 'page')
  // Karte and Inbox stay locked for her, as for anyone without a profile.
  await expect(page.getByTestId('tabs.karteLocked')).toBeVisible()
  // She is no host: no "Gratulieren".
  await expect(page.getByTestId('orga.congratulate')).toHaveCount(0)

  await page.goto('/orga/protokoll')
  await expect(page.getByTestId('orgaLog.screen')).toHaveAttribute('data-status', 'ready')
})

test('a ban: account locked and address blocked, refused in German, lifted again', async ({ page, browser }) => {
  const target = await freshMember('Bente')
  const observer = mona
  touched.push(target.id)
  const onMap = async () =>
    ((await createMembers(observer.client).listMapMembers()).data ?? []).some((m) => m.id === target.id)
  expect(await onMap()).toBe(true)

  // She is signed in on her own phone.
  const herContext = await browser.newContext({ ...test.info().project.use })
  const herPage = await herContext.newPage()
  await signInWithSession(herPage, target)
  await herPage.goto('/karte')
  await expect(herPage.getByTestId('tabs.bar')).toBeVisible()

  await signInWithSession(page, nina)

  // Who is connected with whom (variant a of docs/plans/orga-connections.md): she is alone first,
  // then connected with Mona; the list's counter, both filters and „Verbunden mit“ say so.
  await page.goto('/orga/mitglieder?ansicht=ohne-verbindung')
  await page.getByTestId('orgaMembers.search').fill(target.name)
  const alone = page.getByTestId('orgaMembers.row').filter({ hasText: target.name })
  await expect(alone).toHaveCount(1)
  await expect(alone.getByTestId('orgaMembers.connections')).toHaveText('0')
  await connectMembers(observer, target)
  await page.goto('/orga/mitglieder?ansicht=eine-verbindung')
  await page.getByTestId('orgaMembers.search').fill(target.name)
  const single = page.getByTestId('orgaMembers.row').filter({ hasText: target.name })
  await expect(single).toHaveCount(1)
  await expect(single.getByTestId('orgaMembers.connections')).toHaveText('1')
  await page.goto(`/orga/mitglieder/${target.id}`)
  await expect(page.getByTestId('orgaMember.connection')).toHaveCount(1)
  await expect(page.getByTestId('orgaMember.connection')).toHaveAttribute('data-member-id', observer.id)
  await expect(page.getByTestId('orgaMember.connections')).toContainText('Nachrichten siehst du nie')

  await expect(page.getByTestId('orgaMember.name')).toHaveText(target.name)
  await expect(page.getByTestId('orgaMember.write')).toBeVisible()
  await page.getByTestId('orgaMember.banStart').click()
  await expect(page.getByTestId('orgaBan.title')).toHaveText(`${target.name.split(' ')[0]} sperren?`)
  await expect(page.getByTestId('orgaBan.account')).toContainText('kann sich nicht mehr anmelden')
  await expect(page.getByTestId('orgaBan.email')).toContainText(target.email)
  await expect(page.getByTestId('orgaBan.email')).toContainText('für neue Anmeldungen blockiert')
  await page.getByTestId('orgaBan.reason').fill('Test der Sperre')
  await page.getByTestId('orgaBan.confirm').click()
  await expect(page.getByTestId('orgaBan')).toHaveCount(0)
  await expect(page.getByTestId('orgaMember.ban')).toBeVisible()
  await expect(page.getByTestId('orgaMember.bannedBy')).toHaveText('Nina Sommer')
  await expect(page.getByTestId('orgaMember.banReason')).toContainText('Test der Sperre')
  await expect(page.getByTestId('orgaMember.banStart')).toHaveCount(0)

  // Gone from everybody's map, her address blocked.
  expect(await onMap()).toBe(false)
  const blocked = await sql('select 1 from public.banned_emails where email = $1', [target.email])
  expect(blocked).toHaveLength(1)

  // Her phone: the next screen signs her out and says why.
  await herPage.reload()
  await expect(herPage).toHaveURL(/\/sign-in$/)
  await expect(herPage.getByTestId('signIn.error')).toHaveText(ACCOUNT_BANNED)
  // A new code is refused too.
  await emailCooldown()
  const before = await mailCount(target.email)
  await herPage.getByTestId('signIn.email').fill(target.email)
  await herPage.getByTestId('signIn.submit').click()
  await expect(herPage).toHaveURL(/\/verify$/)
  for (let i = 0; i < 50 && (await mailCount(target.email)) === before; i++) await sleep(200)
  await herPage.getByTestId('verify.code').fill(await readMailedCode(target.email))
  await expect(herPage.getByTestId('verify.error')).toHaveText(ACCOUNT_BANNED)
  await herContext.close()

  // "Sperre aufheben": everything is back.
  await page.getByTestId('orgaMember.unban').click()
  await expect(page.getByTestId('orgaMember.ban')).toHaveCount(0)
  await expect(page.getByTestId('orgaMember.banStart')).toBeVisible()
  await expect.poll(onMap).toBe(true)
  expect(await sql('select 1 from public.banned_emails where email = $1', [target.email])).toHaveLength(0)
})

test('a report: never the chat, and "Erledigt" records who and when', async ({ page }) => {
  const reporter = mona
  const reported = await freshMember('Theda')
  const goner = await freshMember('Gisa')
  touched.push(reported.id)

  const SECRET = `Geheim ${tag()} nur zwischen uns`
  const NOTE = `Sie schreibt mir jeden Abend ${tag()}.`
  const conversation = await connectMembers(reporter, reported)
  expect((await createChat(reported.client).send(conversation, SECRET, newClientId())).error).toBeNull()
  expect(
    (await createSafety(reporter.client).report(reported.id, { reason: 'belaestigung', note: NOTE, conversationId: conversation })).error,
  ).toBeNull()
  expect((await createSafety(goner.client).report(reported.id, { reason: 'spam' })).error).toBeNull()
  // The second reporter deletes her account: her report stays, from nobody.
  await sql('delete from auth.users where id = $1', [goner.id])

  const reports = (await createAdmin(nina.client).reports()).data ?? []
  const fromChat = reports.find((r) => r.reported.id === reported.id && r.reporter)!
  const anonymous = reports.find((r) => r.reported.id === reported.id && !r.reporter)!
  touched.push(fromChat.id)

  await signInWithSession(page, nina)
  await page.goto('/orga/meldungen')
  await expect(page.getByTestId('orgaReports.screen')).toHaveAttribute('data-segment', 'open')
  const rows = page.getByTestId('orgaReports.row').filter({ hasText: reported.name })
  await expect(rows).toHaveCount(2)
  await expect(page.locator(`[data-report-id="${anonymous.id}"]`)).toContainText('Spam oder Werbung · von anonym')
  await expect(page.locator(`[data-report-id="${fromChat.id}"]`)).toContainText(`Belästigung · von ${reporter.name.split(' ')[0]}`)

  await page.locator(`[data-report-id="${anonymous.id}"]`).click()
  await expect(page.getByTestId('orgaReport.reporter')).toHaveText('anonym')
  await page.goBack()

  await page.locator(`[data-report-id="${fromChat.id}"]`).click()
  await expect(page).toHaveURL(new RegExp(`/orga/meldungen/${fromChat.id}$`))
  await expect(page.getByTestId('orgaReport.reported')).toHaveText(reported.name)
  await expect(page.getByTestId('orgaReport.reason')).toHaveText('Belästigung')
  await expect(page.getByTestId('orgaReport.reporter')).toHaveText(reporter.name)
  await expect(page.getByTestId('orgaReport.note')).toHaveText(NOTE)
  await expect(page.getByTestId('orgaReport.originTitle')).toHaveText('Aus einem Chat gemeldet')
  await expect(page.getByTestId('orgaReport.privacy')).toHaveText(
    'Der Chat bleibt privat. Niemand kann ihn öffnen, auch die Orga nicht.',
  )
  await expect(page.locator('body')).not.toContainText(SECRET)
  await expect(page.getByTestId('orgaReport.viewProfile')).toHaveAttribute('href', `/orga/mitglieder/${reported.id}`)

  await page.getByTestId('orgaReport.resolve').click()
  await expect(page.getByTestId('orgaReport.resolved')).toContainText('von Nina Sommer · heute,')
  await expect(page.getByTestId('orgaReport.resolve')).toHaveCount(0)
  await page.reload()
  await expect(page.getByTestId('orgaReport.resolved')).toContainText('von Nina Sommer · heute,')
  const [stored] = await sql<{ resolved_by: string }>('select resolved_by from public.reports where id = $1', [fromChat.id])
  expect(stored?.resolved_by).toBe(nina.id)

  await page.goto('/orga/meldungen?status=erledigt')
  await expect(page.locator(`[data-report-id="${fromChat.id}"]`)).toContainText('Erledigt von Nina, heute')
  await expect(page.locator(`[data-report-id="${anonymous.id}"]`)).toHaveCount(0)
})

test('the Protokoll lists the ban, the unban and the resolved report', async ({ page }) => {
  await signInWithSession(page, nina)
  await page.goto('/orga/protokoll')
  await expect(page.getByTestId('orgaLog.screen')).toHaveAttribute('data-status', 'ready')
  const banned = await sql<{ target_label: string }>(
    `select target_label from public.admin_log where action = 'member_banned' and target_id = any($1::uuid[])`,
    [touched],
  )
  const name = banned[0]!.target_label
  const entries = page.getByTestId('orgaLog.entry')
  await expect(entries.filter({ hasText: `Nina hat ${name} gesperrt` })).toContainText('Grund: Test der Sperre')
  await expect(entries.filter({ hasText: `Nina hat die Sperre von ${name} aufgehoben` })).toBeVisible()
  await expect(entries.filter({ hasText: 'Nina hat eine Meldung über' }).first()).toBeVisible()
  await expect(entries.filter({ hasText: `Nina hat ${name} gesperrt` })).toHaveAttribute('href', /\/orga\/mitglieder\//)
})

test('Profil-Auswahl: a new genre reaches Profil bearbeiten; removing a used one asks first, and she keeps it', async ({
  page,
  browser,
}) => {
  const label = `${TEST_OPTION_PREFIX} Hörbücher`
  const ninaPage = page
  await signInWithSession(ninaPage, nina)
  await ninaPage.goto('/orga')
  await ninaPage.getByTestId('orga.rowOptions').click()
  await expect(ninaPage).toHaveURL(/\/orga\/auswahl/)
  await expect(ninaPage.getByTestId('options.screen')).toHaveAttribute('data-status', 'ready')

  // Nina adds a genre: it comes last, with nobody having it yet.
  await ninaPage.getByTestId('options.add').click()
  await ninaPage.getByTestId('options.addLabel').fill(label)
  await ninaPage.getByTestId('options.addSheet.action').click()
  const row = ninaPage.getByTestId('options.row').filter({ hasText: label })
  await expect(row).toContainText('noch niemand')
  await expect(ninaPage.getByTestId('options.row').last()).toContainText(label)
  const [added] = await sql<{ id: string; key: string }>('select id, key from public.profile_options where label = $1', [label])
  touched.push(added!.id)

  // Mona finds it in Profil bearbeiten and picks it.
  const context = await browser.newContext({ ...test.info().project.use })
  const monaPage = await context.newPage()
  await signInWithSession(monaPage, mona)
  await monaPage.goto('/profil/bearbeiten')
  await monaPage.getByTestId('profileEdit.genres').click()
  const chip = monaPage.getByTestId(`profileEdit.sheet.genres.${added!.key}`)
  await expect(chip).toHaveText(label)
  await chip.click()
  await monaPage.getByTestId('profileEdit.sheet.action').click()
  await expect(monaPage.getByTestId('profileEdit.sheet')).toBeHidden()
  await expect.poll(async () => (await sql<{ genres: string[] }>('select genres from public.profiles where id = $1', [mona.id]))[0]!.genres)
    .toContain(added!.key)

  // Nina removes it: one member has it, so she is asked first.
  await ninaPage.reload()
  await row.click()
  await expect(ninaPage.getByTestId('options.editLabel')).toHaveValue(label)
  await ninaPage.getByTestId('options.remove').click()
  await expect(ninaPage.getByTestId('options.confirm')).toContainText('Wird von 1 Mitglied genutzt. Trotzdem entfernen?')
  await ninaPage.getByTestId('options.confirm.confirm').click()
  await expect(ninaPage.getByTestId('options.confirm')).toBeHidden()
  await expect(row).toHaveCount(0)
  await expect(ninaPage.getByTestId('options.retired').filter({ hasText: label })).toContainText('1 Mitglied')

  // Mona keeps it, chosen, on her form (it stands after the offered ones).
  await monaPage.goto('/profil/bearbeiten')
  await monaPage.getByTestId('profileEdit.genres').click()
  await expect(chip).toHaveAttribute('aria-pressed', 'true')
  await context.close()

  // The Protokoll tells of it, and leads to the list.
  await ninaPage.goto('/orga/protokoll')
  const line = ninaPage.getByTestId('orgaLog.entry').filter({ hasText: `Nina hat „${label}“ aus den Genres entfernt` })
  await expect(line).toBeVisible()
  await expect(line).toHaveAttribute('href', /\/orga\/auswahl\?liste=genre/)
})
