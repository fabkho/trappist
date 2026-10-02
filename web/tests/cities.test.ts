import { describe, expect, it } from 'vitest'
import { PHOTON_URL, searchCities } from '@/data/cities'

/**
 * The city search is the one call that leaves our own stack, so it is tested
 * against a stand-in for Photon: what is asked for, and what is made of the
 * answer. One opt-in test (PHOTON_LIVE=1) asks the real service, to catch
 * Photon changing under us without making every run depend on it.
 */

type Feature = {
  name: string
  osmValue?: string
  osmKey?: string
  country?: string
  county?: string
  state?: string
  lng: number
  lat: number
}

function feature({ name, osmValue = 'city', osmKey = 'place', country = 'DE', county, state, lng, lat }: Feature) {
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [lng, lat] },
    properties: { name, osm_key: osmKey, osm_value: osmValue, countrycode: country, county, state },
  }
}

/** A fetch that answers with `body` and remembers what it was asked. */
function stubFetch(body: unknown, init: { status?: number } = {}) {
  const calls: string[] = []
  const fetchImpl = (async (input: string | URL | Request) => {
    calls.push(String(input))
    return new Response(JSON.stringify(body), {
      status: init.status ?? 200,
      headers: { 'content-type': 'application/json' },
    })
  }) as typeof fetch
  return { fetchImpl, calls }
}

const FREIBURG_ANSWER = {
  type: 'FeatureCollection',
  features: [
    // Across the border, inside the bounding box.
    feature({ name: 'Freiburg', osmValue: 'village', country: 'FR', county: 'Moselle', state: 'Grand Est', lng: 6.85, lat: 48.76 }),
    feature({ name: 'Freiburg im Breisgau', state: 'Baden-Württemberg', lng: 7.8494005, lat: 47.9960901 }),
    // The same city again, as its boundary.
    feature({ name: 'Freiburg im Breisgau', state: 'Baden-Württemberg', lng: 7.85, lat: 47.99 }),
    feature({ name: 'Freiburg (Elbe)', osmValue: 'village', county: 'Landkreis Stade', state: 'Niedersachsen', lng: 9.28, lat: 53.82 }),
    // Not a place to live in.
    feature({ name: 'Freiburger Straße', osmKey: 'highway', osmValue: 'residential', state: 'Berlin', lng: 13.4, lat: 52.5 }),
    feature({ name: 'Freiburg-Mitte', osmValue: 'suburb', state: 'Baden-Württemberg', lng: 7.85, lat: 47.99 }),
    // Berlin is a state of its own and comes without either.
    feature({ name: 'Berlin', lng: 13.3951309, lat: 52.5173885 }),
    feature({ name: 'Lindau (Bodensee)', osmValue: 'town', county: 'Landkreis Lindau', state: 'Bayern', lng: 9.69, lat: 47.55 }),
  ],
}

describe('searching for a city', () => {
  it('asks Photon in German, inside Germany, for cities, towns and villages', async () => {
    const { fetchImpl, calls } = stubFetch({ features: [] })
    await searchCities('  Freiburg ', fetchImpl)

    expect(calls).toHaveLength(1)
    const url = new URL(calls[0])
    expect(`${url.origin}${url.pathname}`).toBe(PHOTON_URL)
    expect(url.searchParams.get('q')).toBe('Freiburg')
    expect(url.searchParams.get('lang')).toBe('de')
    expect(url.searchParams.get('bbox')).toBe('5.86,47.27,15.04,55.06')
    expect(url.searchParams.getAll('osm_tag')).toEqual(['place:city', 'place:town', 'place:village'])
  })

  it('keeps German places to live in, once each, with what tells them apart', async () => {
    const { fetchImpl } = stubFetch(FREIBURG_ANSWER)
    expect(await searchCities('Freiburg', fetchImpl)).toEqual({
      error: null,
      data: [
        { name: 'Freiburg im Breisgau', region: 'Baden-Württemberg', lat: 47.9960901, lng: 7.8494005 },
        { name: 'Freiburg (Elbe)', region: 'Landkreis Stade, Niedersachsen', lat: 53.82, lng: 9.28 },
        { name: 'Berlin', region: null, lat: 52.5173885, lng: 13.3951309 },
        { name: 'Lindau (Bodensee)', region: 'Landkreis Lindau, Bayern', lat: 47.55, lng: 9.69 },
      ],
    })
  })

  it('stops at the limit', async () => {
    const many = {
      features: Array.from({ length: 30 }, (_, i) =>
        feature({ name: `Dorf ${i}`, osmValue: 'village', state: 'Bayern', lng: 11, lat: 48 }),
      ),
    }
    const { fetchImpl } = stubFetch(many)
    expect((await searchCities('Dorf', fetchImpl)).data).toHaveLength(8)
    expect((await searchCities('Dorf', fetchImpl, { limit: 3 })).data).toHaveLength(3)
  })

  it('waits for two letters before asking anything', async () => {
    const { fetchImpl, calls } = stubFetch(FREIBURG_ANSWER)
    expect(await searchCities(' F ', fetchImpl)).toEqual({ data: [], error: null })
    expect(calls).toHaveLength(0)
  })

  it('says so in German when Photon does not answer', async () => {
    const unavailable = 'Die Ortssuche antwortet gerade nicht. Bitte versuch es gleich noch einmal.'
    const { fetchImpl } = stubFetch({ message: 'busy' }, { status: 503 })
    expect(await searchCities('Freiburg', fetchImpl)).toEqual({ data: null, error: unavailable })

    const offline = (async () => {
      throw new TypeError('fetch failed')
    }) as typeof fetch
    expect(await searchCities('Freiburg', offline)).toEqual({ data: null, error: unavailable })
  })

  it('treats a search she typed past as no results, not as a failure', async () => {
    const aborted = (async () => {
      throw new DOMException('The operation was aborted.', 'AbortError')
    }) as typeof fetch
    expect(await searchCities('Freiburg', aborted)).toEqual({ data: [], error: null })
  })
})

describe.skipIf(process.env.PHOTON_LIVE !== '1')('the real Photon (PHOTON_LIVE=1)', () => {
  it('finds Freiburg im Breisgau, and only German places', async () => {
    const { data, error } = await searchCities('Freiburg')
    expect(error).toBeNull()
    expect(data!.map((c) => c.name)).toContain('Freiburg im Breisgau')
    for (const city of data!) {
      expect(city.lat).toBeGreaterThan(47)
      expect(city.lat).toBeLessThan(55.2)
      expect(city.lng).toBeGreaterThan(5.8)
      expect(city.lng).toBeLessThan(15.1)
    }
  })
})
