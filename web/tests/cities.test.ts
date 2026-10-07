import { describe, expect, it } from 'vitest'
import { GEOAPIFY_URL, parseGeoapify, PHOTON_URL, searchCities } from '@/data/cities'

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

// ------------------------------------------------------------------ Geoapify

type GeoResult = {
  city?: string
  name?: string
  county?: string
  state?: string
  country?: string
  type?: string
  lat: number
  lon: number
}

function geo({ city, name, county, state, country = 'de', type = 'city', lat, lon }: GeoResult) {
  return { city, name, county, state, country_code: country, result_type: type, lat, lon }
}

/** Geoapify's `format=json` answer for "Freib", trimmed to what the parser reads. */
const GEOAPIFY_FREIB = {
  results: [
    geo({ city: 'Freiburg im Breisgau', county: 'Freiburg im Breisgau', state: 'Baden-Württemberg', lat: 47.9960901, lon: 7.8494005 }),
    // The same city again (its municipality).
    geo({ city: 'Freiburg im Breisgau', county: 'Freiburg im Breisgau', state: 'Baden-Württemberg', lat: 47.9960901, lon: 7.8494005 }),
    geo({ city: 'Freiburg (Elbe)', county: 'Landkreis Stade', state: 'Niedersachsen', lat: 53.82, lon: 9.28 }),
    geo({ city: 'Freiberg', county: 'Landkreis Mittelsachsen', state: 'Sachsen', lat: 50.91, lon: 13.34 }),
    // Not a place: a street that slipped through, and one across the border.
    geo({ name: 'Freiburger Straße', city: 'Berlin', state: 'Berlin', type: 'street', lat: 52.5, lon: 13.4 }),
    geo({ city: 'Fribourg', state: 'Fribourg', country: 'ch', lat: 46.8, lon: 7.15 }),
  ],
  query: { text: 'Freib' },
}

describe('searching through Geoapify (with a key)', () => {
  it('asks the autocomplete for German cities, in German, with the key', async () => {
    const { fetchImpl, calls } = stubFetch({ results: [] })
    await searchCities(' Freib ', fetchImpl, { geoapifyKey: 'test-key' })

    expect(calls).toHaveLength(1)
    const url = new URL(calls[0])
    expect(`${url.origin}${url.pathname}`).toBe(GEOAPIFY_URL)
    expect(Object.fromEntries(url.searchParams)).toEqual({
      text: 'Freib',
      type: 'city',
      filter: 'countrycode:de',
      lang: 'de',
      format: 'json',
      limit: '16',
      apiKey: 'test-key',
    })
  })

  it('keeps German cities once each, the state telling them apart', async () => {
    const { fetchImpl } = stubFetch(GEOAPIFY_FREIB)
    const providers: string[] = []
    expect(
      await searchCities('Freib', fetchImpl, {
        geoapifyKey: 'test-key',
        onProvider: (p) => providers.push(p),
      }),
    ).toEqual({
      error: null,
      data: [
        { name: 'Freiburg im Breisgau', region: 'Baden-Württemberg', lat: 47.9960901, lng: 7.8494005 },
        { name: 'Freiburg (Elbe)', region: 'Niedersachsen', lat: 53.82, lng: 9.28 },
        { name: 'Freiberg', region: 'Sachsen', lat: 50.91, lng: 13.34 },
      ],
    })
    expect(providers).toEqual(['geoapify'])
  })

  it('says the search is unavailable when Geoapify fails, and never asks Photon (the privacy policy names Geoapify alone)', async () => {
    const unavailable = 'Die Ortssuche antwortet gerade nicht. Bitte versuch es gleich noch einmal.'
    for (const status of [429, 500]) {
      const { fetchImpl, calls } = stubFetch({ message: 'daily limit' }, { status })
      const providers: string[] = []
      expect(await searchCities('Freibu', fetchImpl, { geoapifyKey: 'test-key', onProvider: (p) => providers.push(p) })).toEqual({
        data: null,
        error: unavailable,
      })
      // One call, to Geoapify; Photon was not tried.
      expect(calls).toHaveLength(1)
      expect(calls[0]).toContain(GEOAPIFY_URL)
      expect(calls.some((url) => url.startsWith(PHOTON_URL))).toBe(false)
      expect(providers).toEqual([])
    }
    const offline = (async () => {
      throw new TypeError('fetch failed')
    }) as typeof fetch
    expect(await searchCities('Freibu', offline, { geoapifyKey: 'test-key' })).toEqual({ data: null, error: unavailable })
  })

  it('names the county only for namesakes in one state, and no region for a city-state', () => {
    expect(
      parseGeoapify({
        results: [
          geo({ city: 'Neustadt', county: 'Landkreis Coburg', state: 'Bayern', lat: 50.32, lon: 11.12 }),
          geo({ city: 'Neustadt', county: 'Landkreis Neustadt an der Waldnaab', state: 'Bayern', lat: 49.73, lon: 12.17 }),
          geo({ city: 'Neustadt', county: 'Landkreis Marburg-Biedenkopf', state: 'Hessen', lat: 50.85, lon: 9.11 }),
          geo({ city: 'Berlin', state: 'Berlin', lat: 52.5173885, lon: 13.3951309 }),
          // Some answers carry the place as `name` only.
          geo({ name: 'Lindau (Bodensee)', county: 'Landkreis Lindau', state: 'Bayern', lat: 47.55, lon: 9.69 }),
        ],
      }),
    ).toEqual([
      { name: 'Neustadt', region: 'Landkreis Coburg, Bayern', lat: 50.32, lng: 11.12 },
      { name: 'Neustadt', region: 'Landkreis Neustadt an der Waldnaab, Bayern', lat: 49.73, lng: 12.17 },
      { name: 'Neustadt', region: 'Hessen', lat: 50.85, lng: 9.11 },
      { name: 'Berlin', region: null, lat: 52.5173885, lng: 13.3951309 },
      { name: 'Lindau (Bodensee)', region: 'Bayern', lat: 47.55, lng: 9.69 },
    ])
    expect(parseGeoapify(null)).toEqual([])
    expect(parseGeoapify({ results: Array.from({ length: 12 }, (_, i) => geo({ city: `Dorf ${i}`, state: 'Bayern', lat: 48, lon: 11 })) }, 3)).toHaveLength(3)
  })

  /** Geoapify answers with `geoapify`, Photon with `photon`; records who was asked. */
  function twoServices(geoapify: () => Promise<Response>) {
    const asked: string[] = []
    const fetchImpl = (async (input: string | URL | Request) => {
      const url = String(input)
      if (url.startsWith(GEOAPIFY_URL)) {
        asked.push('geoapify')
        return geoapify()
      }
      asked.push('photon')
      return new Response(JSON.stringify(FREIBURG_ANSWER), { status: 200 })
    }) as typeof fetch
    return { fetchImpl, asked }
  }

  it.each([
    ['its daily limit (429)', async () => new Response('{"message":"Too many requests"}', { status: 429 })],
    ['a refused key (401)', async () => new Response('{}', { status: 401 })],
    ['no connection to it', async (): Promise<Response> => { throw new TypeError('fetch failed') }],
    ['a broken answer', async () => new Response('<html>', { status: 200 })],
  ])('never hands the search to Photon on %s, and says so in German', async (_, geoapify) => {
    // #47: with a key (production) the privacy policy names Geoapify alone.
    const { fetchImpl, asked } = twoServices(geoapify)
    const reasons: string[] = []
    const providers: string[] = []
    const result = await searchCities('Freiburg', fetchImpl, {
      geoapifyKey: 'test-key',
      onFailure: (reason) => reasons.push(reason),
      onProvider: (p) => providers.push(p),
    })
    expect(asked).toEqual(['geoapify'])
    expect(result).toEqual({
      data: null,
      error: 'Die Ortssuche antwortet gerade nicht. Bitte versuch es gleich noch einmal.',
    })
    expect(reasons).toHaveLength(1)
    expect(providers).toEqual([])
  })

  it('asks Photon straight away without a key', async () => {
    const { fetchImpl, asked } = twoServices(async () => new Response('{}'))
    for (const key of [undefined, null, '', '  ']) {
      asked.length = 0
      await searchCities('Freiburg', fetchImpl, { geoapifyKey: key })
      expect(asked).toEqual(['photon'])
    }
  })

  it('does not fall back for a search she typed past', async () => {
    const { fetchImpl, asked } = twoServices(async () => {
      throw new DOMException('The operation was aborted.', 'AbortError')
    })
    expect(await searchCities('Freiburg', fetchImpl, { geoapifyKey: 'test-key' })).toEqual({
      data: [],
      error: null,
    })
    expect(asked).toEqual(['geoapify'])
  })

  it('says so in German when Photon does not answer either (no key)', async () => {
    const down = (async () => new Response('', { status: 503 })) as typeof fetch
    expect(await searchCities('Freiburg', down, { geoapifyKey: null })).toEqual({
      data: null,
      error: 'Die Ortssuche antwortet gerade nicht. Bitte versuch es gleich noch einmal.',
    })
  })
})

describe.skipIf(!process.env.GEOAPIFY_KEY)('the real Geoapify (GEOAPIFY_KEY=…)', () => {
  it('finds Freiburg im Breisgau, and only German places', async () => {
    let failed = false
    const { data, error } = await searchCities('Freiburg', undefined, {
      geoapifyKey: process.env.GEOAPIFY_KEY,
      onFailure: () => (failed = true),
    })
    expect(failed).toBe(false)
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
