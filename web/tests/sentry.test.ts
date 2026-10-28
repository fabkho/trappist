import { describe, expect, it } from 'vitest'
import { sentryDsn, sentryEnvironment } from '~/utils/sentryConfig'
import { scrubEvent, scrubString } from '~/utils/sentryScrub'
import { FROZEN_MS, MAX_REPORTS, WATCH_TICK_MS, watchFrozen } from '~/utils/uiFrozen'

/** Sentry (issue #278): what may leave the phone, when Sentry runs at all, and the „UI frozen“ watchdog. */

const ID = '3f2b8c1e-5a47-4d0e-9b6a-1c2d3e4f5a6b'

describe('sentryDsn: no DSN, no Sentry', () => {
  it('is off for an empty, missing or malformed value', () => {
    for (const raw of [undefined, null, '', '   ', 42, 'not a url', 'https://ingest.de.sentry.io/1']) expect(sentryDsn(raw)).toBe('')
  })
  it('accepts an EU DSN and trims it', () => {
    const dsn = 'https://abc123@o4500.ingest.de.sentry.io/4510'
    expect(sentryDsn(`  ${dsn}\n`)).toBe(dsn)
  })
  it('refuses a DSN outside the EU region or a plain-http one', () => {
    expect(sentryDsn('https://abc@o1.ingest.us.sentry.io/2')).toBe('')
    expect(sentryDsn('https://abc@o1.ingest.sentry.io/2')).toBe('')
    expect(sentryDsn('https://abc@evil.example/2')).toBe('')
    expect(sentryDsn('http://abc@o1.ingest.de.sentry.io/2')).toBe('')
  })
})

describe('sentryEnvironment', () => {
  it('tells production, preview and dev apart', () => {
    expect(sentryEnvironment('app.bookretreats-with-nina.com', false)).toBe('production')
    expect(sentryEnvironment('0a1b2c.trappist.pages.dev', false)).toBe('preview')
    expect(sentryEnvironment('main.trappist.pages.dev', false)).toBe('preview')
    expect(sentryEnvironment('localhost', false)).toBe('dev')
    expect(sentryEnvironment('app.bookretreats-with-nina.com', true)).toBe('dev')
  })
})

describe('scrubString', () => {
  it('cuts a URL at its query and hash, also inside a longer string', () => {
    expect(scrubString('https://x.supabase.co/rest/v1/profiles?select=*&name=eq.Ida#top')).toBe('https://x.supabase.co/rest/v1/profiles')
    expect(scrubString('GET https://x.supabase.co/rest/v1/rpc/feed?limit=5 failed')).toBe('GET https://x.supabase.co/rest/v1/rpc/feed failed')
    expect(scrubString('/chat/abc?draft=hallo')).toBe('/chat/abc')
  })
  it('replaces e-mail addresses and member ids', () => {
    expect(scrubString('sign-in failed for ida@example.com')).toBe('sign-in failed for [email]')
    expect(scrubString(`/members/${ID}/books`)).toBe('/members/:id/books')
    expect(scrubString(`id=eq.${ID.toUpperCase()}`)).toBe('id=eq.:id')
  })
  it('leaves an ordinary message alone', () => {
    expect(scrubString("Cannot read properties of undefined (reading 'name')")).toBe("Cannot read properties of undefined (reading 'name')")
  })
})

describe('scrubEvent', () => {
  const event = () => ({
    event_id: 'e1',
    release: '1.29.0',
    environment: 'production',
    server_name: 'ida-iphone',
    user: { id: ID, email: 'ida@example.com', username: 'Ida', ip_address: '1.2.3.4' },
    request: {
      url: `https://app.bookretreats-with-nina.com/members/${ID}?tab=books#x`,
      query_string: 'tab=books',
      cookies: { sb: 'secret' },
      headers: { 'User-Agent': 'x', Authorization: 'Bearer abc' },
      data: { body: 'Hallo Nina, wie geht es dir?' },
    },
    exception: { values: [{ type: 'Error', value: 'insert failed for ida@example.com', stacktrace: { frames: [{ filename: 'app:///_nuxt/a.js', lineno: 3 }] } }] },
    contexts: { vue: { propsData: { text: 'Hallo Nina' }, componentName: 'ChatBubble' } },
    breadcrumbs: [
      { category: 'console', message: 'draft: Hallo Nina' },
      { category: 'ui.input', message: 'input#message' },
      { category: 'ui.click', message: 'button[aria-label="Ida Müller"]', timestamp: 1 },
      { category: 'fetch', data: { url: `https://x.supabase.co/rest/v1/profiles?id=eq.${ID}`, status_code: 500 } },
      { category: 'navigation', data: { from: `/chat/${ID}?x=1`, to: '/feed' } },
    ],
    spans: [{ description: 'GET https://x.supabase.co/rest/v1/rpc/feed?limit=5', data: { 'http.query': '?limit=5', 'http.response.status_code': 200, 'url.full': 'https://x.supabase.co/rest/v1/rpc/feed?limit=5' } }],
    transaction: `/members/${ID}`,
  })

  it('removes the person, the IP and the server name', () => {
    const out = scrubEvent(event()) as Record<string, unknown>
    expect(out).not.toHaveProperty('user')
    expect(out).not.toHaveProperty('server_name')
    expect(JSON.stringify(out)).not.toMatch(/1\.2\.3\.4|Ida|ida@|ida-iphone/)
  })
  it('keeps of the request only the URL without query and hash, with the id replaced', () => {
    const out = scrubEvent(event()) as { request: Record<string, unknown> }
    expect(out.request).toEqual({ url: 'https://app.bookretreats-with-nina.com/members/:id' })
  })
  it('drops console and typing breadcrumbs, a click\'s selector and every query string', () => {
    const out = scrubEvent(event()) as { breadcrumbs: Record<string, unknown>[] }
    expect(out.breadcrumbs.map((b) => b.category)).toEqual(['ui.click', 'fetch', 'navigation'])
    expect(out.breadcrumbs[0]).toEqual({ category: 'ui.click', timestamp: 1 })
    expect(out.breadcrumbs[1]).toEqual({ category: 'fetch', data: { url: 'https://x.supabase.co/rest/v1/profiles', status_code: 500 } })
    expect(out.breadcrumbs[2]).toEqual({ category: 'navigation', data: { from: '/chat/:id', to: '/feed' } })
  })
  it('keeps what says what broke: stack, release, environment, status', () => {
    const out = scrubEvent(event()) as Record<string, any>
    expect(out.release).toBe('1.29.0')
    expect(out.environment).toBe('production')
    expect(out.exception.values[0].stacktrace.frames[0]).toEqual({ filename: 'app:///_nuxt/a.js', lineno: 3 })
    expect(out.exception.values[0].value).toBe('insert failed for [email]')
    expect(out.breadcrumbs[1].data.status_code).toBe(500)
  })
  it('cleans a transaction: route, spans, no component props', () => {
    const out = scrubEvent(event()) as Record<string, any>
    expect(out.transaction).toBe('/members/:id')
    expect(out.spans[0]).toEqual({ description: 'GET https://x.supabase.co/rest/v1/rpc/feed', data: { 'http.response.status_code': 200 } })
    expect(out.contexts.vue).toEqual({ componentName: 'ChatBubble' })
  })
  it('does not mutate its input and survives an event with only a message', () => {
    const input = event()
    const copy = JSON.parse(JSON.stringify(input))
    scrubEvent(input)
    expect(input).toEqual(copy)
    expect(scrubEvent({ message: 'hello' })).toEqual({ message: 'hello' })
  })
  it('drops an event it cannot read instead of sending it raw', () => {
    const loop: Record<string, unknown> = {}
    Object.defineProperty(loop, 'boom', { enumerable: true, get() { throw new Error('x') } })
    expect(scrubEvent(loop)).toBeNull()
  })
})

describe('watchFrozen', () => {
  function rig() {
    let t = 0
    let tick = () => {}
    let visibility = () => {}
    let visible = true
    const stops = { timer: 0, visibility: 0 }
    const reports: number[] = []
    const stop = watchFrozen((ms) => reports.push(ms), {
      now: () => t,
      every: (fn) => { tick = fn; return () => { stops.timer += 1 } },
      onVisibility: (fn) => { visibility = fn; return () => { stops.visibility += 1 } },
      isVisible: () => visible,
    })
    return {
      reports, stop, stops,
      advance(ms: number) { t += ms; tick() },
      hide() { visible = false; visibility() },
      show() { visible = true; visibility() },
    }
  }

  it('stays quiet while the ticks come on time, also at a slow 4 s block', () => {
    const w = rig()
    for (let i = 0; i < 10; i++) w.advance(WATCH_TICK_MS)
    w.advance(WATCH_TICK_MS + FROZEN_MS - 1)
    expect(w.reports).toEqual([])
  })
  it('reports a block of 5 s or more, as the time beyond the tick', () => {
    const w = rig()
    w.advance(WATCH_TICK_MS + FROZEN_MS)
    w.advance(WATCH_TICK_MS + 12_000)
    expect(w.reports).toEqual([5_000, 12_000])
  })
  it('ignores a gap while the page was in the background', () => {
    const w = rig()
    w.hide()
    w.advance(60_000)
    w.show()
    w.advance(WATCH_TICK_MS)
    expect(w.reports).toEqual([])
  })
  it('reports at most MAX_REPORTS a page load and stops cleanly', () => {
    const w = rig()
    for (let i = 0; i < MAX_REPORTS + 3; i++) w.advance(WATCH_TICK_MS + FROZEN_MS)
    expect(w.reports).toHaveLength(MAX_REPORTS)
    w.stop()
    expect(w.stops).toEqual({ timer: 1, visibility: 1 })
  })
})
