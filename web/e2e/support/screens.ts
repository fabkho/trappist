import { expect, type Page, type Route } from '@playwright/test'
import { landscapePng } from './wizard'

/**
 * The Edge Function `screens` (TMDB behind it), answered in the browser: its real source never answers a test (the
 * function itself runs against a TMDB stub in web/tests/screens-function.test.ts); everything else — the palette,
 * the rows, saving, the profile — is the real thing. The same way e2e/edit-optimistic.spec.ts answers `books`.
 */

export type ScreenHit = { tmdb_id: number; kind: 'movie' | 'tv'; title: string; year: number | null; poster: string | null }

export const FLEABAG: ScreenHit = { tmdb_id: 67070, kind: 'tv', title: 'Fleabag', year: 2016, poster: '/flea0stub.jpg' }
export const DUNE: ScreenHit = { tmdb_id: 438631, kind: 'movie', title: 'Dune', year: 2021, poster: '/dune0stub.jpg' }
export const ARCANE: ScreenHit = { tmdb_id: 94605, kind: 'tv', title: 'Arcane', year: 2021, poster: '/arcane0stub.jpg' }
/** What a query finds: a prefix of the title is enough. */
export const SCREEN_ANSWERS: Record<string, ScreenHit[]> = { flea: [FLEABAG, DUNE], dune: [DUNE], arca: [ARCANE] }

/** The function, answered in the browser: what was asked, in order, and the posters asked to be kept. */
export async function stubScreens(page: Page): Promise<{ queries: string[]; posters: string[]; kept: string[] }> {
  const asked = { queries: [] as string[], posters: [] as string[], kept: [] as string[] }
  const poster = landscapePng(120, 180).buffer
  await page.route('**/functions/v1/screens**', async (route: Route) => {
    const request = route.request()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' } })
    if (request.method() === 'GET') {
      asked.posters.push(new URL(request.url()).searchParams.get('poster') ?? '')
      return route.fulfill({ status: 200, contentType: 'application/octet-stream', body: poster })
    }
    const body = request.postDataJSON() ?? {}
    // The posters of a whole list in one call (web/AGENTS.md, "Edge Function calls"): one base64 picture per path asked, in order.
    if (Array.isArray(body.posters)) {
      asked.posters.push(...body.posters.map(String))
      const image = Buffer.from(poster).toString('base64')
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ posters: body.posters.map(() => image) }) })
    }
    // Saving a picked suggestion asks the function to keep its poster (`store`): no search.
    if (body.store) {
      asked.kept.push(String(body.store))
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ poster: null }) })
    }
    const q = String(body.q ?? '')
    asked.queries.push(q)
    const items = SCREEN_ANSWERS[q.toLowerCase().slice(0, 4)] ?? []
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items }) })
  })
  return asked
}

/**
 * Fills the next place of a Serien & Filme list from the search: „Serie oder Film hinzufügen“ opens a place and
 * its palette (`field` is the list's title test id: `wizardMore.screen.title`), she types, takes suggestion `n`.
 */
export async function pickScreen(page: Page, field: string, query: string, suggestion = 0): Promise<void> {
  const places = await page.getByTestId(field).count()
  await page.getByTestId(field.replace(/\.title$/, '.add')).click()
  await page.getByTestId(`${field}Query`).pressSequentially(query, { delay: 30 })
  await page.getByTestId(`${field}Suggestion`).nth(suggestion).click()
  await expect(page.getByTestId(`${field}Palette`)).toHaveCount(0)
  await expect(page.getByTestId(field)).toHaveCount(places + 1)
}

/** …or as typed (Return, „… so eintragen“): the title alone, no TMDB entry. */
export async function typeScreen(page: Page, field: string, title: string): Promise<void> {
  const places = await page.getByTestId(field).count()
  await page.getByTestId(field.replace(/\.title$/, '.add')).click()
  await page.getByTestId(`${field}Query`).fill(title)
  await page.getByTestId(`${field}Query`).press('Enter')
  await expect(page.getByTestId(`${field}Palette`)).toHaveCount(0)
  await expect(page.getByTestId(field)).toHaveCount(places + 1)
}
