import { failed, loaded, type Loaded } from './result'

/** One result of the city search: what the about step shows and saves. */
export type City = {
  /** Display name, e.g. "Freiburg im Breisgau". */
  name: string
  /** What tells two places of the same name apart: the state ("Niedersachsen"), with Photon also the county. Null for a city that is its own state. */
  region: string | null
  /** The place's centre. The database jitters it on save; it is never stored as is. */
  lat: number
  lng: number
}

export const PHOTON_URL = 'https://photon.komoot.io/api/'

// Germany's extent (spec 9: Germany only; the extent is one constant). Photon
// treats it as a bounding box, which also takes in Strasbourg, Basel and
// Salzburg, so results are filtered by country code as well.
const GERMANY_BBOX = '5.86,47.27,15.04,55.06'

// Cities, towns and villages. An `osm_tag` filter rather than Photon's `layer`:
// a town that is formally part of a bigger municipality, Lindau (Bodensee) for
// one, is a "district" to the layer and would never be found.
const PLACE_TYPES = ['city', 'town', 'village'] as const

const SEARCH_UNAVAILABLE = 'Die Ortssuche antwortet gerade nicht. Bitte versuch es gleich noch einmal.'

/** Shorter than this, Photon returns noise; the field just waits for more letters. */
export const MIN_QUERY_LENGTH = 2

type PhotonFeature = {
  geometry?: { coordinates?: [number, number] }
  properties?: {
    name?: string
    osm_key?: string
    osm_value?: string
    countrycode?: string
    county?: string
    state?: string
  }
}

/** Photon's answer as the about step needs it. Exported for its tests. */
export function parsePhoton(body: unknown, limit = 8): City[] {
  const features = (body as { features?: PhotonFeature[] } | null)?.features ?? []
  const seen = new Set<string>()
  const cities: City[] = []
  for (const feature of features) {
    const p = feature.properties ?? {}
    const coordinates = feature.geometry?.coordinates
    if (!p.name || !coordinates) continue
    if (p.countrycode !== 'DE') continue
    if (p.osm_key !== 'place' || !PLACE_TYPES.includes(p.osm_value as (typeof PLACE_TYPES)[number])) {
      continue
    }
    const region = [p.county, p.state].filter(Boolean).join(', ') || null
    // The same place often comes back twice (as a node and as its boundary).
    const key = `${p.name}|${region ?? ''}`
    if (seen.has(key)) continue
    seen.add(key)
    const [lng, lat] = coordinates
    cities.push({ name: p.name, region, lat, lng })
    if (cities.length === limit) break
  }
  return cities
}

// ------------------------------------------------------------------ Geoapify

/**
 * Geoapify's autocomplete (an EU company, OSM data): the search members use.
 * Photon's public server takes seconds per query; Geoapify answers in tens of
 * milliseconds, so typing feels like a search. It needs a key (public, limited
 * to our origins in the Geoapify dashboard). With a key (production), Geoapify
 * is the only service asked: when it fails, the search says so rather than
 * falling back to Photon, so the privacy policy names one place-search
 * provider (#47). Without a key (dev, CI), Photon answers. A later switch to a
 * table of our own only replaces what is behind `searchCities`.
 */
export const GEOAPIFY_URL = 'https://api.geoapify.com/v1/geocode/autocomplete'

type GeoapifyResult = {
  name?: string
  city?: string
  county?: string
  state?: string
  country_code?: string
  result_type?: string
  lat?: number
  lon?: number
}

/**
 * Geoapify's answer (`format=json`) as the about step needs it. Exported for
 * its tests. `region` is the state, which tells the usual namesakes apart
 * ("Freiburg im Breisgau, Baden-Württemberg" / "Freiburg (Elbe), Niedersachsen");
 * only two places of one name in one state also show their county. A place
 * that is its own state (Berlin, Hamburg) has no region.
 */
export function parseGeoapify(body: unknown, limit = 8): City[] {
  const results = (body as { results?: GeoapifyResult[] } | null)?.results ?? []
  type Found = City & { county: string | null; state: string | null }
  const found: Found[] = []
  const seen = new Set<string>()
  for (const r of results) {
    const name = r.city ?? r.name
    if (!name || typeof r.lat !== 'number' || typeof r.lon !== 'number') continue
    if (r.country_code?.toLowerCase() !== 'de') continue
    if (r.result_type && r.result_type !== 'city') continue
    const state = r.state && r.state !== name ? r.state : null
    const county = r.county && r.county !== name ? r.county : null
    // The same place can come back twice (as the city and as its municipality).
    const key = `${name}|${state ?? ''}|${county ?? ''}`
    if (seen.has(key)) continue
    seen.add(key)
    found.push({ name, region: state, lat: r.lat, lng: r.lon, county, state })
    if (found.length === limit) break
  }
  // Namesakes within one state: the county is what tells them apart.
  const perNameAndState = new Map<string, number>()
  for (const f of found) {
    const key = `${f.name}|${f.state ?? ''}`
    perNameAndState.set(key, (perNameAndState.get(key) ?? 0) + 1)
  }
  return found.map(({ name, lat, lng, county, state }) => {
    const twins = (perNameAndState.get(`${name}|${state ?? ''}`) ?? 0) > 1
    const region = twins ? [county, state].filter(Boolean).join(', ') || null : state
    return { name, region, lat, lng }
  })
}

// ------------------------------------------------------------- the search

/** Who answered a search: the attribution under the results names it. */
export type CitySearchProvider = 'geoapify' | 'photon'

export type CitySearchOptions = {
  limit?: number
  signal?: AbortSignal
  /** Geoapify's public key; without one, Photon is asked. */
  geoapifyKey?: string | null
  /** Called when Geoapify was asked but failed (the search then reports the failure). */
  onFailure?: (reason: string) => void
  /** Called with whoever answered, for the attribution. */
  onProvider?: (provider: CitySearchProvider) => void
}

const isAbort = (error: unknown) => (error as { name?: string })?.name === 'AbortError'

/** The aborted search, the answer, or why Geoapify could not give one. */
async function askGeoapify(
  q: string,
  key: string,
  fetchImpl: typeof fetch,
  limit: number,
  signal?: AbortSignal,
): Promise<{ aborted: true } | { cities: City[] } | { failure: string }> {
  const url = new URL(GEOAPIFY_URL)
  url.searchParams.set('text', q)
  url.searchParams.set('type', 'city')
  url.searchParams.set('filter', 'countrycode:de')
  url.searchParams.set('lang', 'de')
  url.searchParams.set('format', 'json')
  // Asked for a few more: the de-duplication thins them out.
  url.searchParams.set('limit', String(Math.min(limit * 2, 20)))
  url.searchParams.set('apiKey', key)
  try {
    const response = await fetchImpl(url.toString(), { signal })
    if (!response.ok) return { failure: `HTTP ${response.status}` }
    return { cities: parseGeoapify(await response.json(), limit) }
  } catch (error) {
    if (isAbort(error)) return { aborted: true }
    return { failure: String((error as Error)?.message ?? error) }
  }
}

async function askPhoton(
  q: string,
  fetchImpl: typeof fetch,
  limit: number,
  signal?: AbortSignal,
): Promise<Loaded<City[]>> {
  const url = new URL(PHOTON_URL)
  url.searchParams.set('q', q)
  url.searchParams.set('lang', 'de')
  // Asked for generously: the country filter and the de-duplication thin it out.
  url.searchParams.set('limit', String(limit * 3))
  url.searchParams.set('bbox', GERMANY_BBOX)
  for (const type of PLACE_TYPES) url.searchParams.append('osm_tag', `place:${type}`)

  try {
    const response = await fetchImpl(url.toString(), { signal })
    if (!response.ok) return failed(SEARCH_UNAVAILABLE)
    return loaded(parsePhoton(await response.json(), limit))
  } catch (error) {
    if (isAbort(error)) return loaded([])
    return failed(SEARCH_UNAVAILABLE)
  }
}

/**
 * Searches German cities, towns and villages by name, in German: Geoapify when
 * a key is given, Photon (komoot's OSM geocoder) only without one. A failing
 * Geoapify (an error, a refused key, its daily limit: 429) is reported as the
 * search being unavailable, never handed to Photon. `fetchImpl` is the
 * seam for tests and defaults to the platform's fetch. An aborted search (the
 * member typed on) resolves to no results rather than an error.
 */
export async function searchCities(
  query: string,
  fetchImpl: typeof fetch = (input, init) => globalThis.fetch(input, init),
  { limit = 8, signal, geoapifyKey, onFailure, onProvider }: CitySearchOptions = {},
): Promise<Loaded<City[]>> {
  const q = query.trim()
  if (q.length < MIN_QUERY_LENGTH) return loaded([])

  const key = geoapifyKey?.trim()
  if (key) {
    const answer = await askGeoapify(q, key, fetchImpl, limit, signal)
    if ('aborted' in answer) return loaded([])
    if ('cities' in answer) {
      onProvider?.('geoapify')
      return loaded(answer.cities)
    }
    onFailure?.(answer.failure)
    return failed(SEARCH_UNAVAILABLE)
  }
  const result = await askPhoton(q, fetchImpl, limit, signal)
  if (!result.error && !signal?.aborted) onProvider?.('photon')
  return result
}
