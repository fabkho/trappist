import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { devices, expect, test, type Page } from '@playwright/test'
import { signInWithSession } from '../e2e/support/session'
import { createChat } from '../app/data/chat'
import { createConnections } from '../app/data/connections'
import { createInbox } from '../app/data/inbox'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { adminClient, newClient, sleep, sql } from '../tests/support/stack'

/**
 * The screenshots of the group chat (docs/plans/groups.md, G3; written to docs/screenshots/groups-g3, git-ignored: never committed), 390 × 844, both themes, and the proof that the 1:1 chat and
 * Friends' list did not move. A script, not a test; run from `web/` against a stack of your own:
 *
 *   SHOTS_PHASE=before   on `main`: makes the scene (four members, 1:1 chats, no group: main cannot read a group row),
 *                        writes `scene.json` and the 1:1 screens as `before-*.png`
 *   SHOTS_PHASE=after    on the branch: the same members, the same screens as `after-*.png` and a byte comparison with
 *                        `before-*` (the 1:1 chat and Friends' list must be 0 px apart), then two groups (one with a
 *                        system line, one muted) and the new screens: Friends with group rows, the group chat, its info
 *
 *   E2E_PORT=3102 SHOTS_DIR=../docs/screenshots/groups-g3 SHOTS_PHASE=after \
 *     pnpm exec playwright test -c playwright.shots.config.ts scripts/groups-shots.spec.ts
 */

const DIR = process.env.SHOTS_DIR || fileURLToPath(new URL('../../docs/screenshots/groups-g3', import.meta.url))
const SCENE = join(DIR, 'scene.json')
const PHASE = process.env.SHOTS_PHASE === 'before' ? 'before' : 'after'

test.use({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE', timezoneId: 'Europe/Berlin', reducedMotion: 'reduce' })

type Scene = {
  members: Record<'ida' | 'berit' | 'clara' | 'dora', { email: string; id: string; name: string }>
  withBerit: string
  withClara: string
  groups?: { krimi: string; stumm: string }
}

const NAMES = { ida: 'Ida Beispiel', berit: 'Berit Brandt', clara: 'Clara Keller', dora: 'Dora Winter' } as const

/** A member of an earlier run: a fresh session for her address (the way the fixtures sign in, no mail). */
async function reopen(who: { email: string; id: string; name: string }): Promise<Member> {
  const client = newClient()
  const link = await adminClient().auth.admin.generateLink({ type: 'magiclink', email: who.email })
  if (link.error) throw new Error(link.error.message)
  const verified = await client.auth.verifyOtp({ token_hash: link.data.properties.hashed_token, type: 'email' })
  if (verified.error) throw new Error(verified.error.message)
  return { ...who, client }
}

async function say(from: Member, conversation: string, text: string) {
  const sent = await createChat(from.client).send(conversation, text, crypto.randomUUID())
  if (sent.error !== null) throw new Error(sent.error)
  await sleep(40)
}

async function makeScene(): Promise<Scene> {
  const made = {} as Record<keyof typeof NAMES, Member>
  for (const key of Object.keys(NAMES) as (keyof typeof NAMES)[]) {
    made[key] = await signUpMember(NAMES[key])
    await completeMember(made[key])
  }
  const connect = async (a: Member, b: Member) => {
    const asked = await createConnections(a.client).request(b.id)
    if (asked.error !== null) throw new Error(asked.error)
    const accepted = await createConnections(b.client).respond(asked.data.id!, true)
    if (accepted.error !== null) throw new Error(accepted.error)
    const conversation = await createInbox(a.client).conversationWith(b.id)
    return conversation.data!
  }
  const withBerit = await connect(made.ida, made.berit)
  const withClara = await connect(made.ida, made.clara)
  await connect(made.ida, made.dora)
  await say(made.berit, withBerit, 'Hast du „Die Wand“ schon gelesen?')
  await say(made.ida, withBerit, 'Noch nicht, aber sie liegt ganz oben auf dem Stapel.')
  await say(made.berit, withBerit, 'Dann bin ich gespannt, was du sagst.')
  await say(made.clara, withClara, 'Bis Samstag im Wald!')
  return {
    members: Object.fromEntries((Object.keys(NAMES) as (keyof typeof NAMES)[]).map((k) => [k, { email: made[k].email, id: made[k].id, name: made[k].name }])) as Scene['members'],
    withBerit,
    withClara,
  }
}

async function visit(page: Page, who: Member, theme: 'blau' | 'papier', path: string, ready: string) {
  await signInWithSession(page, who)
  await page.addInitScript((value) => window.localStorage.setItem('bookretreats.theme', value), theme)
  await page.goto(path)
  await expect(page.locator(ready).first()).toBeVisible({ timeout: 30_000 })
  // Entrance motions and the cold-start reads settle; nothing is photographed mid-way.
  await page.waitForTimeout(2500)
}

async function shot(page: Page, name: string) {
  mkdirSync(DIR, { recursive: true })
  await page.screenshot({ path: join(DIR, `${name}.png`) })
}

test('the 1:1 screens, and the groups', async ({ browser }) => {
  mkdirSync(DIR, { recursive: true })
  let scene: Scene
  if (PHASE === 'before' && !existsSync(SCENE)) {
    scene = await makeScene()
    writeFileSync(SCENE, JSON.stringify(scene, null, 2))
  } else {
    if (!existsSync(SCENE)) throw new Error('No scene: run SHOTS_PHASE=before on main first')
    scene = JSON.parse(readFileSync(SCENE, 'utf8')) as Scene
  }
  const ida = await reopen(scene.members.ida)

  // 1 · The screens that must not move: Friends' list (1:1 rows only) and a 1:1 chat. What she has read is part of the
  // picture (bold rows, „Gelesen“), so it is put back before each one.
  for (const theme of ['blau', 'papier'] as const) {
    await sql(`update public.messages set read_at = null where conversation_id = any($1::uuid[])`, [[scene.withBerit, scene.withClara]])
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE', timezoneId: 'Europe/Berlin', reducedMotion: 'reduce' })
    const page = await context.newPage()
    await visit(page, ida, theme, '/friends', '[data-testid="inbox.conversation"]')
    await shot(page, `${PHASE}-friends-${theme}`)
    await page.goto(`/friends/${scene.withBerit}`)
    await expect(page.getByTestId('chat.message').first()).toBeVisible({ timeout: 30_000 })
    await page.waitForTimeout(2500)
    await shot(page, `${PHASE}-chat-${theme}`)
    await context.close()
  }
  if (PHASE === 'before') return

  // 2 · Byte for byte against main: a 1:1 chat and Friends' list are 0 px apart. (Only while no group exists: the first run
  // of this phase; a later run would draw the groups' rows in the list, which is the point of them.)
  for (const theme of scene.groups ? [] : ['blau', 'papier']) {
    for (const screen of ['friends', 'chat']) {
      const before = readFileSync(join(DIR, `before-${screen}-${theme}.png`))
      const after = readFileSync(join(DIR, `after-${screen}-${theme}.png`))
      expect(after.equals(before), `${screen} (${theme}) differs from main`).toBe(true)
    }
  }

  // 3 · The groups.
  const berit = await reopen(scene.members.berit)
  const clara = await reopen(scene.members.clara)
  const dora = await reopen(scene.members.dora)
  if (!scene.groups) {
    const make = async (creator: Member, others: Member[], title: string) => {
      const { data, error } = await creator.client.rpc('create_group', { p_title: title, p_members: others.map((m) => m.id), p_client_id: crypto.randomUUID() })
      if (error) throw new Error(error.message)
      return data as string
    }
    const krimi = await make(ida, [berit, clara], 'Krimi-Runde')
    await say(berit, krimi, 'Willkommen in der Runde! Wer liest gerade was?')
    await say(clara, krimi, 'Ich bin mitten in „Effi Briest“ und kann nicht aufhören.')
    await say(clara, krimi, 'Das Ende habe ich schon dreimal gelesen.')
    await say(ida, krimi, 'Dann fange ich mit dem Anfang an. Wann treffen wir uns?')
    await ida.client.rpc('add_group_members', { p_conversation: krimi, p_members: [dora.id] })
    await say(dora, krimi, 'Danke fürs Hinzufügen, ich freue mich!')
    await say(berit, krimi, 'Donnerstag, 19 Uhr?')
    const stumm = await make(ida, [clara, dora], 'Lesekreis Freitag')
    await say(clara, stumm, 'Ich bringe Kuchen mit.')
    await say(dora, stumm, 'Und den Wein, falls jemand vergisst.')
    scene.groups = { krimi, stumm }
    writeFileSync(SCENE, JSON.stringify(scene, null, 2))
  }
  const { krimi, stumm } = scene.groups
  await sql(`update public.chat_group_members set muted_until = 'infinity' where conversation_id = $1 and member_id = $2`, [stumm, ida.id])

  for (const theme of ['blau', 'papier'] as const) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE', timezoneId: 'Europe/Berlin', reducedMotion: 'reduce' })
    const page = await context.newPage()
    await visit(page, ida, theme, '/friends', '[data-testid="inbox.conversation"][data-kind="group"]')
    await shot(page, `groups-friends-${theme}`)

    await page.goto(`/friends/${krimi}`)
    await expect(page.getByTestId('group.head')).toBeVisible({ timeout: 30_000 })
    await page.waitForTimeout(2500)
    // The thread opens at its newest line: names over runs, faces beside the last bubble of a run, the system line.
    await shot(page, `groups-chat-${theme}`)
    // And its beginning: the group's face, its name and the mono line.
    await page.getByTestId('chat.stage').scrollIntoViewIfNeeded()
    await page.getByTestId('chat.stage').evaluate((el) => el.closest('[data-testid="chat.list"], ul, main')?.scrollTo?.({ top: 0 }))
    await page.waitForTimeout(800)
    await shot(page, `groups-chat-head-${theme}`)

    await page.getByTestId('group.infoButton').click()
    await expect(page.getByTestId('group.infoBody')).toBeVisible()
    await page.waitForTimeout(1200)
    await shot(page, `groups-info-${theme}`)
    await context.close()
  }
  void stumm
})
