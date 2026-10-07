import { ref } from 'vue'

/**
 * The layout axis of the design variants (docs/design-variants/README.md), next to the look
 * (`data-theme`): `heute` renders the app's own components, `b` the components of design
 * language B (`design-variants/b/`), `c` those of language C, Libellus' own, all in
 * (`design-variants/c/`), which the dev-only Vite plugin (`vite.ts`) switches in for the
 * originals it lists (an original without a C or B version renders as it is). `?layout=b` picks it and sessionStorage keeps it for the tab.
 * Module state, so the switch modules, the picker and B's components share one ref.
 */
export const LAYOUTS = [
  { key: 'heute', label: 'Heute' },
  { key: 'b', label: 'B' },
  { key: 'c', label: 'C' },
] as const
export type DesignLayout = (typeof LAYOUTS)[number]['key']

export const LAYOUT_STORAGE_KEY = 'bookretreats.designLayout'

/** What `pnpm dev` shows without `?layout=`: B, the language under review (the owner's wish). */
export const DEFAULT_LAYOUT: DesignLayout = 'b'

const isLayout = (value: unknown): value is DesignLayout => LAYOUTS.some((layout) => layout.key === value)

function initial(): DesignLayout {
  if (typeof window === 'undefined') return DEFAULT_LAYOUT
  const fromUrl = new URL(window.location.href).searchParams.get('layout')
  if (isLayout(fromUrl)) sessionStorage.setItem(LAYOUT_STORAGE_KEY, fromUrl)
  const stored = sessionStorage.getItem(LAYOUT_STORAGE_KEY)
  return isLayout(stored) ? stored : DEFAULT_LAYOUT
}

export const designLayout = ref<DesignLayout>(initial())

export function setDesignLayout(key: DesignLayout) {
  designLayout.value = key
  sessionStorage.setItem(LAYOUT_STORAGE_KEY, key)
  document.documentElement.dataset.layout = key
}

if (typeof document !== 'undefined') document.documentElement.dataset.layout = designLayout.value

/**
 * Demo data for reviewing the design (the owner's wish): two made-up friend requests shown on
 * Friends in layout C, from members of the seed. Only in the browser, nothing is written; the
 * picker's "Demo" switch or `?demo=anfragen` turns it on, localStorage keeps it.
 */
export const DEMO_STORAGE_KEY = 'bookretreats.demoRequests'

function initialDemo(): boolean {
  if (typeof window === 'undefined') return false
  if (new URL(window.location.href).searchParams.get('demo') === 'anfragen') localStorage.setItem(DEMO_STORAGE_KEY, '1')
  return localStorage.getItem(DEMO_STORAGE_KEY) === '1'
}

export const demoRequests = ref(initialDemo())

export function setDemoRequests(on: boolean) {
  demoRequests.value = on
  if (on) localStorage.setItem(DEMO_STORAGE_KEY, '1')
  else localStorage.removeItem(DEMO_STORAGE_KEY)
}
