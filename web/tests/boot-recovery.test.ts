import { runInNewContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'
import { guardBuildAsset } from '../functions/_nuxt/[[path]]'
import { BOOT_RELOAD_KEY, bootRecoveryScript } from '~/utils/bootRecovery'

/**
 * The two guards from the blank page after 1.19.0 (docs/parity.md „App-Update“): the Pages Function that keeps
 * the SPA fallback from ever answering for a /_nuxt/ file, and the inline script that reloads a page whose
 * entry could not be loaded.
 */
describe('the /_nuxt/ guard (functions/_nuxt/[[path]].ts)', () => {
  const html = () => new Response('<!DOCTYPE html>', { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } })

  it('turns the SPA fallback for a missing chunk into a 404 nobody keeps', async () => {
    const out = guardBuildAsset('/_nuxt/DYo0e1IM.js', html())
    expect(out.status).toBe(404)
    expect(out.headers.get('cache-control')).toBe('no-store')
    expect(await out.text()).not.toContain('<!DOCTYPE')
  })

  it('serves a real chunk as immutable, and leaves builds/ as Pages has it', () => {
    const js = guardBuildAsset('/_nuxt/2h0qnwce.js', new Response('export{}', { headers: { 'content-type': 'application/javascript' } }))
    expect(js.status).toBe(200)
    expect(js.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    const meta = new Response('{}', { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=0, must-revalidate' } })
    expect(guardBuildAsset('/_nuxt/builds/latest.json', meta).headers.get('cache-control')).toBe('public, max-age=0, must-revalidate')
  })
})

describe('the boot recovery (utils/bootRecovery.ts)', () => {
  function boot(opts: { waiting?: boolean; now?: number; stored?: string } = {}) {
    const store = new Map<string, string>(opts.stored ? [[BOOT_RELOAD_KEY, opts.stored]] : [])
    let onError: ((e: { target: unknown }) => void) | undefined
    const reload = vi.fn()
    const postMessage = vi.fn()
    const swListeners: Record<string, () => void> = {}
    const registration = opts.waiting ? { waiting: { postMessage } } : {}
    const context = {
      addEventListener: (type: string, fn: (e: { target: unknown }) => void) => type === 'error' && (onError = fn),
      sessionStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) },
      location: { reload },
      navigator: {
        serviceWorker: {
          getRegistration: () => Promise.resolve(registration),
          addEventListener: (type: string, fn: () => void) => (swListeners[type] = fn),
        },
      },
      Date: { now: () => opts.now ?? 1_000_000 },
      setTimeout: () => 0,
    }
    runInNewContext(bootRecoveryScript(), context)
    const fail = (target: unknown) => onError?.({ target })
    return { fail, reload, postMessage, swListeners, store }
  }
  const entry = { tagName: 'SCRIPT', type: 'module', src: 'https://app.example/_nuxt/bh29kmd9.js' }
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

  it('reloads when the entry module could not be loaded', async () => {
    const page = boot()
    page.fail(entry)
    await flush()
    expect(page.reload).toHaveBeenCalledOnce()
    expect(page.store.get(BOOT_RELOAD_KEY)).toBe('1000000')
  })

  it('lets a waiting service worker take over first', async () => {
    const page = boot({ waiting: true })
    page.fail(entry)
    await flush()
    expect(page.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
    page.swListeners.controllerchange?.()
    expect(page.reload).toHaveBeenCalledOnce()
  })

  it('reloads at most once a minute, and ignores everything but a /_nuxt/ module script', async () => {
    const again = boot({ stored: '990000' })
    again.fail(entry)
    const other = boot()
    other.fail({ tagName: 'IMG', src: 'https://app.example/_nuxt/x.png' })
    other.fail({ tagName: 'SCRIPT', type: 'module', src: 'https://elsewhere.example/sdk.js' })
    await flush()
    expect(again.reload).not.toHaveBeenCalled()
    expect(other.reload).not.toHaveBeenCalled()
  })
})
