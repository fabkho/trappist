/**
 * Cloudflare Pages Function for every request under /_nuxt/ (the build's hashed chunks, styles, fonts and
 * `builds/latest.json`). Pages builds `web/functions/` (the project's root directory is `web`) and runs this
 * only for /_nuxt/*: every other path is served by Pages as before, the SPA fallback included.
 *
 * Why (hotfix 1.19.1, docs/parity.md „App-Update“): a path Pages has no file for gets the SPA fallback,
 * index.html with status 200, and under /_nuxt/ that answer carries the build's `public, max-age=31536000,
 * immutable`. At the 1.19.0 deploy five new chunks were asked for before the edge served the new deployment;
 * the edge, the browsers and the service workers kept the HTML as the chunk for a year, and the app started
 * to a blank page ("Expected a JavaScript-or-Wasm module script but the server responded with a MIME type of
 * text/html"). Nothing under /_nuxt/ is ever HTML, so an HTML answer here is a missing file: it becomes a
 * 404 that nobody may keep (`no-store`). The page's chunk-error reload (nuxt.config.ts, `app.head`) then
 * finds the file once the deployment has settled, and the service worker's install fails and is tried again
 * instead of precaching the HTML.
 */

type PagesContext = { request: Request; next: () => Promise<Response> }

/** A hashed file: its name changes with its content, so a browser may keep it for good. */
const IMMUTABLE = 'public, max-age=31536000, immutable'

/**
 * The answer Pages has for a /_nuxt/ path, as it may leave the edge. A Function's answer does not get the
 * `_headers` rules, so the caching the build's files had (Nitro's `/_nuxt/*` rule) is set here: immutable for
 * the hashed files, and left as Pages has it for `builds/` (`latest.json` and the build's meta, read fresh).
 */
export function guardBuildAsset(pathname: string, response: Response): Response {
  const type = response.headers.get('content-type') ?? ''
  if (type.toLowerCase().startsWith('text/html')) {
    return new Response('Not found', {
      status: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
    })
  }
  if (response.status !== 200 || pathname.startsWith('/_nuxt/builds/')) return response
  const kept = new Response(response.body, response)
  kept.headers.set('cache-control', IMMUTABLE)
  return kept
}

export const onRequest = async ({ request, next }: PagesContext): Promise<Response> =>
  guardBuildAsset(new URL(request.url).pathname, await next())
