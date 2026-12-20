import { writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { encode } from 'uqr'
import {
  accountExists,
  emailCooldown,
  mailCount,
  readMailedCode,
  sleep,
  sql,
  TEST_DOMAIN,
  TEST_INVITE_LABEL,
  TEST_WEEKEND_PREFIX,
  uniqueEmail,
} from '../tests/support/stack'
import { seedFeatureIntroSeen } from './support/feature-intro'

/**
 * The Orga tab's content (SPEC.md §4.6, #23, #24; docs/parity.md "Orga · Inhalte"): Wochenenden
 * (create, retire) and Einladungen with the QR code, share and copy, revoke and the signup that refuses
 * a revoked code. What stays out is rules: a weekend that ends before it starts, its edit, restore and
 * delete, a taken Volume (tests/admin.test.ts, supabase/tests/weekends_test.sql, orga_test.sql,
 * admin_delete_weekend_test.sql), the birthday lists (tests/admin.test.ts,
 * tests/orga-connection-views.test.ts), the trailing slash of an invite link
 * (tests/route-guard.test.ts), and the invite link's prefill is a step of e2e/auth.spec.ts.
 *
 * The Orga flows run as the seeded host, Nina (nina@trappist.local, admin and host),
 * signed in once through the screens and the mailed code; every flow reuses that
 * session. Whatever they change is a fixture of this run (a weekend titled
 * `Vitest[<domain>] …`, a code labelled `vitest <domain>`), swept with the run; the
 * Protokoll lines Nina leaves about them go in `afterAll`.
 */

const NINA = 'nina@trappist.local'
const SESSION = join(tmpdir(), `trappist-orga-content-e2e-${TEST_DOMAIN}.json`)
const CODE_PREFIX = 'OCT'

/**
 * Signs Nina in through the form. The other Orga suite (or another checkout) may be signing
 * her in at the same moment: the code request can be refused as too soon, or a newer code can
 * replace hers. Either way: wait, then try again.
 */
async function signInNina(page: Page, memberId: string) {
  await seedFeatureIntroSeen(page, memberId)
  for (let attempt = 1; ; attempt++) {
    try {
      await emailCooldown()
      const before = await mailCount(NINA)
      await page.goto('/sign-in')
      await page.getByTestId('signIn.email').fill(NINA)
      await page.getByTestId('signIn.submit').click()
      await expect(page).toHaveURL(/\/verify$/, { timeout: 10_000 })
      for (let i = 0; i < 50 && (await mailCount(NINA)) === before; i++) await sleep(200)
      await page.getByTestId('verify.code').fill(await readMailedCode(NINA))
      await expect(page).toHaveURL(/\/karte$/, { timeout: 10_000 })
      return
    } catch (error) {
      if (attempt >= 5) throw error
      await sleep(2_000 + Math.random() * 3_000)
    }
  }
}

/** The path of the QR's SVG as `ContentQr` draws it, for a value. */
function qrPath(value: string): string {
  const qr = encode(value, { ecc: 'M', border: 0 })
  const parts: string[] = []
  qr.data.forEach((row, y) => row.forEach((dark, x) => dark && parts.push(`M${x} ${y}h1v1h-1z`)))
  return parts.join('')
}

/** A signed-out page in a context of its own (the suite's storage state is Nina's). */
async function signedOutPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  return context.newPage()
}

let ninaId = ''

test.describe('Orga · Inhalte, as the host', () => {
  test.describe.configure({ mode: 'serial' })

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000)
    const [nina] = await sql<{ id: string }>('select id from auth.users where email = $1', [NINA])
    ninaId = nina!.id
    writeFileSync(SESSION, JSON.stringify({ cookies: [], origins: [] }))
    const context = await browser.newContext()
    const page = await context.newPage()
    await signInNina(page, ninaId)
    await context.storageState({ path: SESSION })
    await context.close()
  })

  test.afterAll(async () => {
    // The Protokoll lines about this run's weekends and codes (the seed's stay as they are).
    await sql(
      `delete from public.admin_log
        where actor_id = $1
          and (target_id in (select id from public.weekends where location like $2) or target_label like $3)`,
      [ninaId, `${TEST_WEEKEND_PREFIX} %`, `${CODE_PREFIX}%`],
    )
  })

  test.use({ storageState: SESSION })

  test('Wochenenden: create, retire with the question', async ({ page }) => {
    const place = `${TEST_WEEKEND_PREFIX} Wald ${randomUUID().slice(0, 6)}`
    const [{ top }] = await sql<{ top: number }>('select coalesce(max(volume), 0)::int as top from public.weekends')
    let title = ''
    await page.goto('/orga/wochenenden')
    await expect(page.getByTestId('weekends.screen')).toHaveAttribute('data-status', 'ready')
    await expect(page.getByTestId('weekends.group.upcoming')).toBeVisible()
    await page.getByTestId('weekends.add').click()
    await expect(page).toHaveURL(/\/orga\/wochenenden\/neu$/)

    // No title field: the Volume is prefilled with the next free number.
    await expect(page.getByTestId('weekendForm.title')).toHaveCount(0)
    // Other runs may add a weekend meanwhile, so the prefill is at least the next number after `top`.
    await expect(page.getByTestId('weekendForm.volume')).not.toHaveValue('')
    const prefilled = Number(await page.getByTestId('weekendForm.volume').inputValue())
    expect(prefilled).toBeGreaterThan(top)
    // The flow then writes under a number of its own, far above anything the others take: the
    // prefill is max + 1 as read when the form opened, and a flow running beside this one
    // (a signup that creates its weekend) can take that very number before Save (a refused save
    // stayed on /neu in the 1.13.0 release run). Others always take max + 1, which never lands on
    // this one, and the sweep clears the weekend with the rest.
    const volume = 7000 + Math.floor(Math.random() * 900)
    await page.getByTestId('weekendForm.volume').fill(String(volume))
    title = `Volume ${volume}`

    // Empty: every field says what is missing.
    await page.getByTestId('weekendForm.save').click()
    await expect(page.getByTestId('weekendForm.locationError')).toHaveText('Bitte gib einen Ort ein.')

    await page.getByTestId('weekendForm.start').fill('2027-06-14')
    await page.getByTestId('weekendForm.end').fill('2027-06-16')
    await page.getByTestId('weekendForm.location').fill(place)
    await page.getByTestId('weekendForm.save').click()
    await expect(page).toHaveURL(/\/orga\/wochenenden\/[0-9a-f-]{36}$/)
    const id = page.url().split('/').pop()!
    await expect(page.getByTestId('weekend.screen')).toHaveAttribute('data-active', 'true')
    await expect(page.getByTestId('weekend.summary')).toContainText('14.–16. Juni 2027 · 0 Teilnehmerinnen')
    await expect(page.getByTestId('weekend.attendeesEmpty')).toBeVisible()

    // Retire: a question first; cancel keeps it.
    await page.getByTestId('weekend.retire').click()
    const question = page.getByTestId('weekend.retireConfirm')
    await expect(question).toContainText(`„${title}“ beenden?`)
    await expect(question).toContainText('Wer es schon in ihrem Profil hat, behält es.')
    await question.getByTestId('weekend.retireConfirm.cancel').click()
    await expect(question).toBeHidden()
    await expect(page.getByTestId('weekend.screen')).toHaveAttribute('data-active', 'true')
    await page.getByTestId('weekend.retire').click()
    await question.getByTestId('weekend.retireConfirm.confirm').click()
    await expect(page.getByTestId('weekend.screen')).toHaveAttribute('data-active', 'false')
    await expect(page.getByTestId('weekend.retiredBadge')).toHaveText('beendet')
    await expect(page.getByTestId('weekend.actionNote')).toHaveText('Das Wochenende ist beendet.')
    expect((await sql<{ is_active: boolean }>('select is_active from public.weekends where id = $1', [id]))[0]!.is_active).toBe(false)

    // The list has it under "Beendet", with its note.
    await page.getByTestId('shell.back').click()
    const retired = page.getByTestId('weekends.group.retired')
    await expect(retired.locator(`[data-testid="weekends.row"][data-weekend-id="${id}"]`)).toBeVisible()
    await expect(retired).toContainText('Beendete Wochenenden bleiben in den Profilen stehen')
  })

  test('Einladungen: create a code, its QR encodes the link, share and copy, revoke; signup refuses it', async ({ page, browser, baseURL }) => {
    const code = `${CODE_PREFIX}${randomUUID().slice(0, 6).toUpperCase()}`
    await page.goto('/orga/einladungen')
    await expect(page.getByTestId('invites.screen')).toHaveAttribute('data-status', 'ready')
    // The seed's used-up and revoked codes stand under "Nicht mehr nutzbar".
    await expect(page.locator('[data-testid="invites.row"][data-code="AUSTEN25"]')).toHaveAttribute('data-state', 'revoked')
    await expect(page.locator('[data-testid="invites.row"][data-code="AUSTEN25"]').getByTestId('invites.rowState')).toHaveText('widerrufen')

    await page.getByTestId('invites.add').click()
    await expect(page).toHaveURL(/\/orga\/einladungen\/neu$/)
    await page.getByTestId('inviteNew.label').fill(TEST_INVITE_LABEL)
    // A code of the wrong shape is caught on the device with the database's sentence.
    await page.getByTestId('inviteNew.code').fill('ab')
    await page.getByTestId('inviteNew.submit').click()
    await expect(page.getByTestId('inviteNew.codeError')).toHaveText('Ein Code hat 4 bis 32 Zeichen: Buchstaben, Ziffern und Bindestriche.')
    await page.getByTestId('inviteNew.code').fill(code.toLowerCase())
    await page.getByTestId('inviteNew.maxUses').fill('2')
    await page.getByTestId('inviteNew.maxUsesUp').click()
    await expect(page.getByTestId('inviteNew.maxUses')).toHaveValue('3')
    await page.getByTestId('inviteNew.submit').click()

    await expect(page).toHaveURL(/\/orga\/einladungen\/[0-9a-f-]{36}$/)
    await expect(page.getByTestId('invite.code')).toHaveText(code)
    await expect(page.getByTestId('invite.state')).toHaveText('aktiv')
    await expect(page.getByTestId('invite.usage')).toHaveText('0 von 3')
    await expect(page.getByTestId('invite.expires')).toHaveText('Kein Ablauf')
    await expect(page.getByTestId('invite.createdBy')).toContainText('Nina Sommer, ')
    await expect(page.getByTestId('invite.joinedEmpty')).toHaveText('Noch niemand.')

    // The QR: an inline SVG of exactly the invite link, drawn module by module.
    const link = `${baseURL}/sign-in?code=${code}`
    const qr = page.getByTestId('invite.qr')
    await expect(qr).toHaveAttribute('data-payload', link)
    await expect(page.getByTestId('invite.qrPath')).toHaveAttribute('d', qrPath(link))
    await expect(page.getByTestId('invite.link')).toHaveText(link.replace(/^https?:\/\//, ''))

    // Share: no share sheet in this browser → the link is copied (or says why not).
    await page.evaluate(() => Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }))
    await page.getByTestId('invite.share').click()
    await expect(page.getByTestId('invite.feedback')).toHaveText(/^(Link kopiert\.|Kopieren hat nicht geklappt\..*)$/)
    await page.getByTestId('invite.copy').click()
    await expect(page.getByTestId('invite.feedback')).toHaveText(/^(Kopiert\.|Kopieren hat nicht geklappt\..*)$/)
    // With a share sheet, the link goes to it.
    await page.evaluate(() => {
      const w = window as unknown as { __shared?: unknown }
      Object.defineProperty(navigator, 'share', { value: async (data: unknown) => void (w.__shared = data), configurable: true })
    })
    await page.getByTestId('invite.share').click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { __shared?: { url: string } }).__shared?.url)).toBe(link)

    // Revoke: the question, then the state.
    await page.getByTestId('invite.revoke').click()
    const question = page.getByTestId('invite.revokeConfirm')
    await expect(question).toContainText(`${code} widerrufen?`)
    await question.getByTestId('invite.revokeConfirm.confirm').click()
    await expect(page.getByTestId('invite.screen')).toHaveAttribute('data-state', 'revoked')
    await expect(page.getByTestId('invite.state')).toHaveText('widerrufen')
    await expect(page.getByTestId('invite.revoke')).toHaveCount(0)
    await page.getByTestId('shell.back').click()
    await expect(page.locator(`[data-testid="invites.row"][data-code="${code}"]`)).toHaveAttribute('data-state', 'revoked')

    // Whoever scans it now is refused at signup.
    const stranger = await signedOutPage(browser)
    const email = uniqueEmail('revoked')
    await stranger.goto(`/sign-in?code=${code}`)
    await stranger.getByTestId('signIn.email').fill(email)
    await stranger.getByTestId('signIn.submit').click()
    await expect(stranger).toHaveURL(/\/sign-up$/)
    await expect(stranger.getByTestId('signUp.inviteCode')).toHaveValue(code)
    await stranger.getByTestId('signUp.terms').check()
    await stranger.getByTestId('signUp.submit').click()
    await expect(stranger.getByTestId('signUp.error')).toHaveText('Diesen Einladungscode kennen wir nicht.')
    expect(await accountExists(email)).toBe(false)
    await stranger.context().close()
  })
})
