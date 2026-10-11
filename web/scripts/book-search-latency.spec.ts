import { expect, test } from '@playwright/test'
import { adminClient, newClient } from '../tests/support/stack'
import { signInWithSession } from '../e2e/support/session'

/**
 * Keystroke → results on the phone, against the local stack with `supabase functions serve` and the real
 * upstreams (no stub): the numbers for the book search's before/after table. A script, not a test; it prints.
 *
 *   E2E_PORT=3107 BOOK_QUERIES=a,b,c pnpm exec playwright test -c playwright.guide.config.ts scripts/book-search-latency.spec.ts
 *
 * Per query: from the last keystroke to the first suggestion row, to its first cover, and to the final list
 * (the palette's status line announces it). Upstreams answer a repeated query from their cache in a few ms, so
 * every run wants queries nobody asked lately.
 */
const QUERIES = (process.env.BOOK_QUERIES ?? 'the night circus,stolz und vorurteil,brandon sanderson').split(',')

test('book search latency', async ({ page }) => {
  test.setTimeout(300_000)
  // The seeded dev account (a complete profile; the books of the others' branches may change the fixtures' path).
  const client = newClient()
  const link = await adminClient().auth.admin.generateLink({ type: 'magiclink', email: 'dev@trappist.local' })
  if (link.error) throw link.error
  const verified = await client.auth.verifyOtp({ token_hash: link.data.properties.hashed_token, type: 'email' })
  if (verified.error) throw verified.error
  await signInWithSession(page, { client } as Parameters<typeof signInWithSession>[1])
  await page.goto('/profil/bearbeiten/top')
  await page.getByTestId('wizardTop.title').nth(1).click()
  const query = page.getByTestId('wizardTop.titleQuery')
  await expect(query).toBeFocused()

  const rows: { q: string; row: number; cover: number; complete: number }[] = []
  for (const q of QUERIES) {
    await query.fill('')
    await page.waitForTimeout(600)
    await page.evaluate(() => {
      const w = window as unknown as { __lat: { last: number; row?: number; cover?: number; complete?: number } }
      const input = document.querySelector<HTMLInputElement>('[data-testid="wizardTop.titleQuery"]')!
      w.__lat = { last: 0 }
      input.addEventListener('input', () => (w.__lat.last = performance.now()))
      const tick = () => {
        const now = performance.now()
        const l = w.__lat
        if (l.last) {
          if (l.row === undefined && document.querySelector('[data-testid="wizardTop.titleSuggestion"]')) l.row = now - l.last
          if (l.cover === undefined && document.querySelector('[data-testid="wizardTop.titleSuggestionCover"]')) l.cover = now - l.last
          if (l.complete === undefined && document.querySelector('[data-testid="wizardTop.titleStatus"]')?.textContent?.trim()) l.complete = now - l.last
        }
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
    await query.pressSequentially(q, { delay: 70 })
    await page.waitForFunction(() => (window as unknown as { __lat: { complete?: number } }).__lat.complete !== undefined, null, { timeout: 15_000 }).catch(() => {})
    await page.waitForTimeout(1500)
    const l = await page.evaluate(() => (window as unknown as { __lat: Record<string, number> }).__lat)
    rows.push({ q, row: Math.round(l.row ?? -1), cover: Math.round(l.cover ?? -1), complete: Math.round(l.complete ?? -1) })
    console.log(JSON.stringify(rows.at(-1)))
    await page.waitForTimeout(2500)
  }
  const med = (k: 'row' | 'cover' | 'complete') => {
    const a = rows.map((r) => r[k]).filter((n) => n >= 0).sort((x, y) => x - y)
    return a[Math.floor(a.length / 2)]
  }
  console.log(`median ms after the last keystroke: first row ${med('row')}, first cover ${med('cover')}, final list ${med('complete')}`)
})
