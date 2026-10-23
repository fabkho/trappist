import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { devices, expect, test, type Page } from '@playwright/test'
import { signInWithSession } from '../e2e/support/session'
import { landscapePng } from '../e2e/support/wizard'
import { createConnections } from '../app/data/connections'
import { createGroups } from '../app/data/groups'
import { createInbox } from '../app/data/inbox'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { adminClient, newClient } from '../tests/support/stack'
import { tinyJpeg } from '../tests/support/photo'

/**
 * The screenshots of the group picture and of the crop that moved onto the base's `UiImageCrop` (docs/plans/groups.md, G9;
 * written to docs/screenshots/groups-g9, git-ignored: never committed), 390 × 844, both themes. A script, not a test; run from
 * `web/` against a stack of your own:
 *
 *   SHOTS_PHASE=before   on `main`: makes the scene (a member, two others), opens the wizard's crop in her profile and
 *                        shoots it as `before-crop-*.png`
 *   SHOTS_PHASE=after    on the branch: the same crop as `after-crop-*.png` and a byte comparison (0 px apart), then
 *                        a group with a picture: Friends' row, the chat's head, the info sheet
 *
 *   E2E_PORT=3103 SHOTS_DIR=../docs/screenshots/groups-g9 SHOTS_PHASE=after \
 *     pnpm exec playwright test -c playwright.shots.config.ts scripts/group-photo-shots.spec.ts
 */

const DIR = process.env.SHOTS_DIR || fileURLToPath(new URL('../../docs/screenshots/groups-g9', import.meta.url))
const SCENE = join(DIR, 'scene.json')
const PHASE = process.env.SHOTS_PHASE === 'before' ? 'before' : 'after'

test.use({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE', timezoneId: 'Europe/Berlin', reducedMotion: 'reduce' })

type Who = { email: string; id: string; name: string }
type Scene = { members: Record<'ida' | 'berit' | 'clara', Who> }
const NAMES = { ida: 'Ida Beispiel', berit: 'Berit Brandt', clara: 'Clara Keller' } as const

async function reopen(who: Who): Promise<Member> {
  const client = newClient()
  const link = await adminClient().auth.admin.generateLink({ type: 'magiclink', email: who.email })
  if (link.error) throw new Error(link.error.message)
  const verified = await client.auth.verifyOtp({ token_hash: link.data.properties.hashed_token, type: 'email' })
  if (verified.error) throw new Error(verified.error.message)
  return { ...who, client }
}

async function visit(page: Page, who: Member, theme: 'blau' | 'papier', path: string, ready: string) {
  await signInWithSession(page, who)
  await page.addInitScript((value) => window.localStorage.setItem('bookretreats.theme', value), theme)
  await page.goto(path)
  await expect(page.locator(ready).first()).toBeVisible({ timeout: 30_000 })
  await page.waitForTimeout(2500)
}

async function shot(page: Page, name: string) {
  mkdirSync(DIR, { recursive: true })
  await page.screenshot({ path: join(DIR, `${name}.png`) })
}

test('the wizard’s crop, and a group with a picture', async ({ browser }) => {
  mkdirSync(DIR, { recursive: true })
  let scene: Scene
  if (PHASE === 'before' && !existsSync(SCENE)) {
    const made = {} as Record<keyof typeof NAMES, Member>
    for (const key of Object.keys(NAMES) as (keyof typeof NAMES)[]) {
      made[key] = await signUpMember(NAMES[key])
      await completeMember(made[key])
    }
    for (const other of [made.berit, made.clara]) {
      const asked = await createConnections(made.ida.client).request(other.id)
      if (asked.error !== null) throw new Error(asked.error)
      const accepted = await createConnections(other.client).respond(asked.data.id!, true)
      if (accepted.error !== null) throw new Error(accepted.error)
    }
    scene = { members: Object.fromEntries(Object.entries(made).map(([k, m]) => [k, { email: m.email, id: m.id, name: m.name }])) as Scene['members'] }
    writeFileSync(SCENE, JSON.stringify(scene, null, 2))
  } else {
    if (!existsSync(SCENE)) throw new Error('No scene: run SHOTS_PHASE=before on main first')
    scene = JSON.parse(readFileSync(SCENE, 'utf8')) as Scene
  }
  const ida = await reopen(scene.members.ida)

  // 1 · The crop, as the profile's photo section opens it: zoom 1, and zoomed in with the slider (0 px apart from main).
  for (const theme of ['blau', 'papier'] as const) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE', timezoneId: 'Europe/Berlin', reducedMotion: 'reduce' })
    const page = await context.newPage()
    await visit(page, ida, theme, '/profil/bearbeiten/photo', '[data-testid="wizardPhoto.file"]')
    await page.getByTestId('wizardPhoto.file').setInputFiles(landscapePng())
    await expect(page.getByTestId('wizardCrop.dialog')).toBeVisible()
    await page.waitForTimeout(800)
    await shot(page, `${PHASE}-crop-${theme}`)
    await page.locator('[data-testid="wizardCrop.dialog"] input[type="range"]').fill('2.5')
    await page.waitForTimeout(400)
    await shot(page, `${PHASE}-crop-zoomed-${theme}`)
    await context.close()
  }
  if (PHASE === 'before') return
  for (const theme of ['blau', 'papier']) {
    for (const name of ['crop', 'crop-zoomed']) {
      const before = readFileSync(join(DIR, `before-${name}-${theme}.png`))
      const after = readFileSync(join(DIR, `after-${name}-${theme}.png`))
      expect(after.equals(before), `${name} (${theme}) differs from main`).toBe(true)
    }
  }

  // 2 · A group with a picture: Friends' row, the chat's head, the info sheet.
  const berit = await reopen(scene.members.berit)
  const clara = await reopen(scene.members.clara)
  const made = await createGroups(ida.client).create('Krimi-Runde', [berit.id, clara.id], crypto.randomUUID())
  if (made.error !== null) throw new Error(made.error)
  const set = await createGroups(ida.client).setPhoto(made.data, tinyJpeg(), { face: tinyJpeg() })
  if (set.error !== null) throw new Error(set.error)
  await createInbox(ida.client).inbox()
  for (const theme of ['blau', 'papier'] as const) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE', timezoneId: 'Europe/Berlin', reducedMotion: 'reduce' })
    const page = await context.newPage()
    await visit(page, ida, theme, '/friends', '[data-testid="inbox.conversation"], [data-testid="inbox.group"]')
    await shot(page, `after-friends-${theme}`)
    await page.goto(`/friends/${made.data}`)
    await expect(page.getByTestId('group.head')).toBeVisible({ timeout: 30_000 })
    await page.waitForTimeout(2000)
    await shot(page, `after-head-${theme}`)
    await page.getByTestId('group.infoButton').click()
    await expect(page.getByTestId('group.photo')).toBeVisible()
    await page.waitForTimeout(1200)
    await shot(page, `after-info-${theme}`)
    await context.close()
  }
})
