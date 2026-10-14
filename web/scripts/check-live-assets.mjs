#!/usr/bin/env node
/**
 * Asks the live site for every file the service worker precaches and checks that each one comes back as what
 * it is: a chunk as JavaScript, a style as CSS, a font as a font, never as the SPA's index.html (the blank page
 * after 1.19.0, docs/parity.md „App-Update“). The release runs it after Cloudflare Pages has deployed
 * (`.github/workflows/release.yml`, job `live-assets`); a red job is the owner's mail.
 *
 *   node scripts/check-live-assets.mjs [https://app.bookretreats-with-nina.com]
 *
 * Every request carries a query of its own, so it reaches Pages past any copy the edge keeps, and then once
 * more without: a file Pages has but the edge answers wrongly is a stale edge copy (purge it), a file Pages
 * answers wrongly itself is missing from the deployment. Exit code 1 lists both.
 */
const base = (process.argv[2] ?? 'https://app.bookretreats-with-nina.com').replace(/\/$/, '')

const EXPECTED = {
  js: /javascript/,
  css: /text\/css/,
  woff2: /font\/woff2|application\/octet-stream/,
  png: /image\/png/,
  svg: /image\/svg\+xml/,
  html: /text\/html/,
}

/** The precache manifest of the live worker: `{url:"_nuxt/x.js",revision:…}` entries. */
export function precachedUrls(sw) {
  return [...new Set([...sw.matchAll(/\{url:"([^"]+)",revision:/g)].map((m) => `/${m[1].replace(/^\//, '')}`))]
}

/** Why an answer is wrong for a path, or null when it is right. */
export function wrongAnswer(path, status, contentType) {
  if (status !== 200) return `status ${status}`
  const ext = path.split('?')[0].split('.').pop() ?? ''
  const want = EXPECTED[ext]
  if (want && !want.test(contentType ?? '')) return `content-type ${contentType}`
  return null
}

async function probe(path, bust) {
  const url = `${base}${path}${bust ? `${path.includes('?') ? '&' : '?'}live-check=${Date.now()}` : ''}`
  try {
    const res = await fetch(url, { redirect: 'manual', headers: { 'cache-control': 'no-cache' } })
    await res.arrayBuffer()
    return wrongAnswer(path, res.status, res.headers.get('content-type'))
  } catch (error) {
    return `fetch failed: ${error.message}`
  }
}

async function main() {
  const sw = await (await fetch(`${base}/sw.js`, { headers: { 'cache-control': 'no-cache' } })).text()
  const paths = precachedUrls(sw)
  if (paths.length === 0) throw new Error(`${base}/sw.js lists no precached files`)
  const problems = []
  const queue = [...paths]
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (let path = queue.shift(); path; path = queue.shift()) {
        const edge = await probe(path, false)
        if (!edge) continue
        const origin = await probe(path, true)
        problems.push(origin ? `${path}: missing from the deployment (${origin})` : `${path}: stale edge copy (${edge}); purge it`)
      }
    }),
  )
  if (problems.length) {
    console.error(`${problems.length} of ${paths.length} precached files are wrong on ${base}:`)
    for (const p of problems.sort()) console.error(`  ${p}`)
    process.exit(1)
  }
  console.log(`All ${paths.length} precached files on ${base} come back as what they are.`)
}

if (import.meta.url === `file://${process.argv[1]}`) await main()
