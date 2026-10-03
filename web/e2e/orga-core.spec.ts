import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { createAdmin } from '../app/data/admin'
import { ACCOUNT_BANNED, createAuth } from '../app/data/auth'
import { createChat, newClientId } from '../app/data/chat'
import { createMembers } from '../app/data/members'
import { createSafety } from '../app/data/safety'
import { connectMembers } from '../tests/support/conversation'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { emailCooldown, mailCount, newClient, readMailedCode, sleep, sql } from '../tests/support/stack'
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
 * `ORGA_SHOTS=<dir>` leaves screenshots there (the phone, and the Übersicht 1280 wide).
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

async function shot(page: Page, name: string) {
  const dir = process.env.ORGA_SHOTS
  if (!dir) return
  await page.addStyleTag({ content: '#nuxt-devtools-container { display: none !important; }' })
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${dir}/${name}.png`, fullPage: process.env.ORGA_SHOTS_FULL === '1' })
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
  await shot(page, 'orga-ohne-profil')

  await page.goto('/orga/protokoll')
  await expect(page.getByTestId('orgaLog.screen')).toHaveAttribute('data-status', 'ready')
})

test('Nina sees the counts, today\'s birthday, and "Gratulieren" opens a chat', async ({ page }) => {
  const birthday = await freshMember('Gerda')
  // Thirty today: the fixture's date of birth moved to today's day and month.
  await sql(`update public.profiles set birth_date = (current_date - interval '30 years')::date where id = $1`, [birthday.id])

  // Other flows add members to the shared stack meanwhile: the counts are
  // checked against the overview this page was given, as the database said it.
  const answers: Array<Record<string, number>> = []
  page.on('response', async (response) => {
    if (response.url().includes('/rest/v1/rpc/admin_overview') && response.ok()) answers.push(await response.json())
  })

  await signInWithSession(page, nina)
  await page.goto('/orga')
  await expect(page.getByTestId('orga.screen')).toHaveAttribute('data-status', 'ready')
  await expect.poll(() => answers.length).toBeGreaterThan(0)
  const overview = answers.at(-1)!
  await expect(page.getByTestId('orga.membersCount')).toHaveText(String(overview.members_complete))
  await expect(page.getByTestId('orga.reportsCount')).toHaveText(String(overview.reports_open))
  await expect(page.getByTestId('orga.invitesActive')).toHaveText(`${overview.invites_active} aktiv`)
  if (overview.reports_open! > 0) await expect(page.getByTestId('tabs.orgaDot')).toBeVisible()

  // The content worker's sections are linked, not built here.
  await expect(page.getByTestId('orga.rowBirthdays')).toHaveAttribute('href', '/orga/geburtstage')
  await expect(page.getByTestId('orga.rowWeekends')).toHaveAttribute('href', '/orga/wochenenden')
  await expect(page.getByTestId('orga.rowInvites')).toHaveAttribute('href', '/orga/einladungen')
  await expect(page.getByTestId('orga.rowIncomplete')).toHaveAttribute('href', '/orga/mitglieder?ansicht=unvollstaendig')

  const tile = page.getByTestId('orga.birthday').filter({ hasText: birthday.name })
  await expect(tile).toContainText('wird 30')
  await shot(page, 'uebersicht')
  if (process.env.ORGA_SHOTS) {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    await shot(page, 'uebersicht-unten')
    await page.evaluate(() => window.scrollTo(0, 0))
    // A wide screen: the same column, centred (no desktop design).
    const phone = page.viewportSize()!
    await page.setViewportSize({ width: 1280, height: 800 })
    await shot(page, 'uebersicht-1280')
    await page.setViewportSize(phone)
  }
  await tile.getByTestId('orga.congratulate').click()
  await expect(page).toHaveURL(/\/inbox\/[0-9a-f-]{36}$/)
  const conversationId = page.url().split('/').at(-1)!
  const [row] = await sql<{ kind: string }>(
    `select kind from public.conversations where id = $1`,
    [conversationId],
  )
  expect(row?.kind).toBe('host')
  await expect(page.getByTestId('chat.name')).toHaveText(birthday.name)
})

test('Mitglieder: search and the four filters', async ({ page }) => {
  const found = mona
  const unfinished = await signUpMember(`Uta ${tag()}`)

  await signInWithSession(page, nina)
  await page.goto('/orga/mitglieder')
  await expect(page.getByTestId('orgaMembers.screen')).toHaveAttribute('data-status', 'ready')

  await page.getByTestId('orgaMembers.search').fill(found.name)
  await expect(page.getByTestId('orgaMembers.row')).toHaveCount(1)
  await expect(page.getByTestId('orgaMembers.row')).toContainText(found.name)
  await expect(page.getByTestId('orgaMembers.row')).toContainText('Freiburg im Breisgau')
  await page.getByTestId('orgaMembers.search').fill('')

  await page.getByTestId('orgaMembers.filter.banned').click()
  await expect(page).toHaveURL(/ansicht=gesperrt/)
  await expect(page.getByTestId('orgaMembers.row').filter({ hasText: 'Sandra Klein' }).getByTestId('orgaMembers.badgeBanned')).toBeVisible()

  await page.getByTestId('orgaMembers.filter.admin').click()
  await expect(page).toHaveURL(/ansicht=orga/)
  await expect(page.getByTestId('orgaMembers.row').filter({ hasText: 'Nina Sommer' }).getByTestId('orgaMembers.badgeHost')).toBeVisible()
  await expect(page.getByTestId('orgaMembers.row').filter({ hasText: ORGA_EMAIL })).toBeVisible()

  await page.getByTestId('orgaMembers.filter.incomplete').click()
  await expect(page).toHaveURL(/ansicht=unvollstaendig/)
  await page.getByTestId('orgaMembers.search').fill(unfinished.name)
  const row = page.getByTestId('orgaMembers.row').filter({ hasText: unfinished.name })
  await expect(row.getByTestId('orgaMembers.badgeIncomplete')).toBeVisible()
  await shot(page, 'mitglieder')

  await row.click()
  await expect(page).toHaveURL(new RegExp(`/orga/mitglieder/${unfinished.id}$`))
  await expect(page.getByTestId('orgaMember.email')).toContainText(unfinished.email)
  await expect(page.getByTestId('orgaMember.missing')).toContainText('Es fehlen noch')
  await expect(page.getByTestId('orgaMember.role')).toHaveText('Mitglied')
  await shot(page, 'mitglied-unvollstaendig')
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
  await page.goto(`/orga/mitglieder/${target.id}`)
  await expect(page.getByTestId('orgaMember.name')).toHaveText(target.name)
  await expect(page.getByTestId('orgaMember.write')).toBeVisible()
  await shot(page, 'mitglied')
  await page.getByTestId('orgaMember.banStart').click()
  await expect(page.getByTestId('orgaBan.title')).toHaveText(`${target.name.split(' ')[0]} sperren?`)
  await expect(page.getByTestId('orgaBan.account')).toContainText('kann sich nicht mehr anmelden')
  await expect(page.getByTestId('orgaBan.email')).toContainText(target.email)
  await expect(page.getByTestId('orgaBan.email')).toContainText('für neue Anmeldungen blockiert')
  await page.getByTestId('orgaBan.reason').fill('Test der Sperre')
  await shot(page, 'mitglied-sperren')
  await page.getByTestId('orgaBan.confirm').click()
  await expect(page.getByTestId('orgaBan.sheet')).toHaveCount(0)
  await expect(page.getByTestId('orgaMember.ban')).toBeVisible()
  await expect(page.getByTestId('orgaMember.bannedBy')).toHaveText('Nina Sommer')
  await expect(page.getByTestId('orgaMember.banReason')).toContainText('Test der Sperre')
  await expect(page.getByTestId('orgaMember.banStart')).toHaveCount(0)
  await shot(page, 'mitglied-gesperrt')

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

  // The database's refusals, in German: not herself.
  await page.goto(`/orga/mitglieder/${nina.id}`)
  await expect(page.getByTestId('orgaMember.badgeHost')).toBeVisible()
  await expect(page.getByTestId('orgaMember.role')).toHaveText('Orga · Gastgeberin')
  await expect(page.getByTestId('orgaMember.write')).toHaveCount(0)
  await page.getByTestId('orgaMember.banStart').click()
  await page.getByTestId('orgaBan.confirm').click()
  await expect(page.getByTestId('orgaBan.error')).toHaveText('Du kannst dich nicht selbst sperren.')
  await page.getByTestId('orgaBan.cancel').click()
  await expect(page.getByTestId('orgaBan.sheet')).toHaveCount(0)
})

test('the host cannot be banned, says the database, in German', async ({ page }) => {
  await signInWithSession(page, orgaAdmin)
  await page.goto(`/orga/mitglieder/${nina.id}`)
  await page.getByTestId('orgaMember.banStart').click()
  await page.getByTestId('orgaBan.confirm').click()
  await expect(page.getByTestId('orgaBan.error')).toHaveText('Die Gastgeberin kann nicht gesperrt werden.')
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
  await shot(page, 'meldungen')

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
  await shot(page, 'meldung')

  await page.getByTestId('orgaReport.resolve').click()
  await expect(page.getByTestId('orgaReport.resolved')).toContainText('von Nina Sommer · heute,')
  await expect(page.getByTestId('orgaReport.resolve')).toHaveCount(0)
  await page.reload()
  await expect(page.getByTestId('orgaReport.resolved')).toContainText('von Nina Sommer · heute,')
  await shot(page, 'meldung-erledigt')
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
  await shot(page, 'protokoll')
})
