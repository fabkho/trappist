import { createPinia, setActivePinia } from 'pinia'
import { vi } from 'vitest'
import * as vue from 'vue'
import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Enough of Nuxt to run a Pinia store in plain Node, for the rules that live in
 * a store and nowhere else (the pending address, when push is asked). The stores
 * lean on Nuxt's auto-imports (`ref`, `computed`, `useBackend`, `useRuntimeConfig`)
 * and on `import.meta.client`; the first two are put on the global scope here,
 * the last is defined in vitest.config.ts. Nothing of Vue's rendering is needed.
 *
 * A route middleware can be imported after `launchApp` and called with a route; what it returns is
 * `{ to, options }` of the `navigateTo` it made, or nothing when it lets the route through.
 *
 * `device` is what the browser keeps: its `localStorage` and `sessionStorage`
 * outlive a store (a relaunch is a new Pinia over the same `device`).
 */

export type Device = { localStorage: Storage; sessionStorage: Storage }

/** A browser's storages, as Maps. */
export function newDevice(): Device {
  const make = (): Storage => {
    const data = new Map<string, string>()
    return {
      get length() {
        return data.size
      },
      key: (index: number) => [...data.keys()][index] ?? null,
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, String(value)),
      removeItem: (key: string) => void data.delete(key),
      clear: () => data.clear(),
    }
  }
  return { localStorage: make(), sessionStorage: make() }
}

/**
 * A new app start on `device`: a fresh Pinia, the Nuxt globals, and the backend
 * (`useBackend`) the stores will reach, if the test needs one.
 */
export function launchApp(
  device: Device,
  { backend = null, publicConfig = {} }: { backend?: SupabaseClient | null; publicConfig?: Record<string, unknown> } = {},
) {
  for (const name of ['ref', 'computed', 'watch', 'reactive', 'shallowRef'] as const) {
    vi.stubGlobal(name, vue[name])
  }
  vi.stubGlobal('useBackend', () => backend)
  vi.stubGlobal('useRuntimeConfig', () => ({ public: publicConfig }))
  // Route middleware: the function itself, and a `navigateTo` that says where it would go.
  vi.stubGlobal('defineNuxtRouteMiddleware', (middleware: unknown) => middleware)
  vi.stubGlobal('navigateTo', (to: unknown, options?: unknown) => ({ to, options }))
  // Listeners are accepted and never fire: nothing here comes online, hides or gets focus.
  const events = { addEventListener: () => undefined, removeEventListener: () => undefined }
  vi.stubGlobal('window', { ...device, ...events })
  vi.stubGlobal('document', { ...events, visibilityState: 'visible' })
  vi.stubGlobal('navigator', { userAgent: 'vitest', platform: '', maxTouchPoints: 0 })
  setActivePinia(createPinia())
}

/** Puts the globals back; call it after a test that launched an app. */
export function closeApp() {
  vi.unstubAllGlobals()
}
