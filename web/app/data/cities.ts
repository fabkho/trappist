import { failed, loaded, type Loaded } from './result'

/** One result of the city search: what the about step shows and saves. */
export type City = {
  /** Display name, e.g. "Freiburg im Breisgau". */
  name: string
  /** What tells two places of the same name apart: "Landkreis Stade, Niedersachsen". Null when Photon has neither. */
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

/**
 * Searches German cities, towns and villages by name through Photon
 * (komoot's OSM geocoder), in German. `fetchImpl` is the seam for tests and
 * defaults to the platform's fetch. An aborted search (the member typed on)
 * resolves to no results rather than an error.
 */
export async function searchCities(
  query: string,
  fetchImpl: typeof fetch = (input, init) => globalThis.fetch(input, init),
  { limit = 8, signal }: { limit?: number; signal?: AbortSignal } = {},
): Promise<Loaded<City[]>> {
  const q = query.trim()
  if (q.length < MIN_QUERY_LENGTH) return loaded([])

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
    if ((error as { name?: string })?.name === 'AbortError') return loaded([])
    return failed(SEARCH_UNAVAILABLE)
  }
}
