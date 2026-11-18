/**
 * The page's own way out of a start that failed to load (hotfix 1.19.1, docs/parity.md „App-Update“).
 *
 * The app's entry is one module script, `<script type="module" src="/_nuxt/…">`; when any file of its
 * import graph cannot be loaded (missing, or answered with HTML: "Expected a JavaScript-or-Wasm module
 * script but the server responded with a MIME type of text/html"), the browser fires `error` on that
 * script, none of the app runs, and the page stays blank, with no tab bar and no way to ask for an update.
 * Nuxt's own chunk-error reload lives in that app, so it never gets the chance.
 *
 * This inline script (nuxt.config.ts, `app.head`, before the entry) listens for exactly that and reloads,
 * at most once a minute (sessionStorage), so a deployment that is still settling gets a second try and
 * a file that is really gone does not loop. A new service worker waiting behind the broken page is told to
 * take over first (`SKIP_WAITING`, the message `updateServiceWorker(true)` sends), so the reload runs on the new
 * release instead of the old worker's precache.
 */
export const BOOT_RELOAD_KEY = 'trappist:boot-reload'
export const BOOT_RELOAD_PAUSE_MS = 60_000

export function bootRecoveryScript(): string {
  return `(function(){addEventListener("error",function(e){var t=e.target;if(!t||t.tagName!=="SCRIPT"||t.type!=="module"||!/\\/_nuxt\\//.test(t.src||""))return;try{var l=Number(sessionStorage.getItem(${JSON.stringify(BOOT_RELOAD_KEY)})||0);if(Date.now()-l<${BOOT_RELOAD_PAUSE_MS})return;sessionStorage.setItem(${JSON.stringify(BOOT_RELOAD_KEY)},String(Date.now()))}catch(x){return}var r=function(){location.reload()},w=navigator.serviceWorker;if(!w)return r();w.getRegistration().then(function(g){if(g&&g.waiting){w.addEventListener("controllerchange",r);g.waiting.postMessage({type:"SKIP_WAITING"});setTimeout(r,3000)}else r()},r)},true)})()`
}
