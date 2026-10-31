import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { edge, insetsPadding, keepInsets, measureInsets } from '../../app/components/map/insets'

/**
 * The camera's padding, whatever the page measured (Sentry 2026-10-31, iOS 17.5 Safari, 1.30.3): one member,
 * three events in one second. `MapScreen.measure()` read the chip row's foot and the floating chrome's top off
 * a page that iOS had moved its toolbar over — the chrome sat *below* the viewport, so `bottom` read negative
 * (and in edge cases NaN) — and `MapCanvas` handed that to MapLibre. `EdgeInsets` takes neither, and a bad
 * value that gets in is not one aborted call: an easing interpolates towards it, the camera keeps the NaN, and
 * every frame after that builds a transform from it and throws inside the render loop (`_updatePlacement`), so
 * the map stops drawing. Here the map is stood in for and watches its own door: nothing but a finite,
 * never-negative number gets through.
 */

/** What the stand-in MapLibre map heard, and what it refused — `EdgeInsets`' own rule. */
const heard = vi.hoisted(() => ({ padding: [] as { top: number; bottom: number; left: number; right: number }[], refuse: [] as unknown[] }))

/** The one thing `EdgeInsets` demands: all four numbers, none of them negative. */
function accept(padding: unknown) {
  const edges = ['top', 'bottom', 'left', 'right'].map((edge) => (padding as Record<string, unknown>)?.[edge])
  const bad = edges.some((value) => typeof value !== 'number' || !Number.isFinite(value) || value < 0)
  if (bad) throw new Error('Invalid value for edge-insets, top, bottom, left and right must all be numbers')
  heard.padding.push(padding as { top: number; bottom: number; left: number; right: number })
}

vi.mock('maplibre-gl', () => {
  class Map {
    touchZoomRotate = { disableRotation: () => {} }
    keyboard = { disableRotation: () => {} }
    setPadding = (padding: unknown) => {
      try {
        accept(padding)
      } catch (error) {
        heard.refuse.push(padding)
        throw error
      }
    }
    jumpTo = () => {}
    fitBounds = () => {}
    getSource = () => undefined
    hasImage = () => true
    addImage = () => {}
    addLayer = () => {}
    addSource = () => {}
    getZoom = () => 5
    getCenter = () => ({ lng: 10.45, lat: 51.17 })
    project = () => ({ x: 0, y: 0 })
    unproject = ([x, y]: [number, number]) => ({ lng: x / 100, lat: y / 100 })
    getContainer = () => ({ clientWidth: 390, clientHeight: 780 })
    resize = () => {}
    remove = () => {}
    on = () => {}
    once = (event: string, listener: () => void) => {
      if (event === 'load') listener()
    }
    easeTo = (options: { padding?: unknown }) => {
      if (options?.padding) {
        try {
          accept(options.padding)
        } catch (error) {
          heard.refuse.push(options.padding)
          throw error
        }
      }
    }
  }
  return { Map, setWorkerUrl: () => {}, Marker: class {} }
})

// The map's worker comes in as a Vite worker URL, which a component test has no bundler for.
vi.mock('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url', () => ({ default: 'maplibre-gl-worker.js' }))

// The style module reads the palette off the page and throws where a token is missing (its own tests):
// here the map's look is not the subject.
vi.mock('../../app/components/map/style', () => ({
  readColors: () => ({}),
  themeStyle: (base: unknown) => base,
  themedPaint: () => [],
}))

// The theme store reads Nuxt's constants; the canvas only re-reads the page's colours when it changes.
vi.mock('../../app/stores/theme', () => ({ useThemeStore: () => ({ theme: 'blau' }) }))

const MapCanvas = (await import('../../app/components/map/MapCanvas.vue')).default

/** MapScreen's two floating boxes: the chip row, and the chrome that sits on the tab bar. */
function box(rect: Partial<DOMRect>) {
  const element = document.createElement('div')
  element.getBoundingClientRect = () => ({ x: 0, y: 0, top: 0, left: 0, right: 390, bottom: 0, width: 390, height: 40, ...rect }) as DOMRect
  return element
}

afterEach(() => {
  heard.padding = []
  heard.refuse = []
  document.body.innerHTML = ''
})

describe('the insets the camera gets', () => {
  it('turns anything that is not a positive number into nothing at all', () => {
    const viewport = 780
    expect(insetsPadding({ top: Number.NaN, bottom: Number.NEGATIVE_INFINITY }, viewport)).toEqual({ top: 0, bottom: 0, left: 0, right: 0 })
    expect(insetsPadding({ top: -96, bottom: -60 }, viewport)).toEqual({ top: 0, bottom: 0, left: 0, right: 0 })
    expect(insetsPadding(null, viewport)).toEqual({ top: 0, bottom: 0, left: 0, right: 0 })
    expect(insetsPadding({ top: 96, bottom: 60 }, 0)).toEqual({ top: 0, bottom: 0, left: 0, right: 0 })
  })

  it('keeps the chrome room it was given, up to half the map', () => {
    expect(insetsPadding({ top: 96, bottom: 60 }, 780)).toEqual({ top: 96, bottom: 60, left: 0, right: 0 })
    // A box the browser reported as tall as the screen is not chrome: half the map is the most it may take.
    expect(edge(900, 780)).toBe(390)
    expect(insetsPadding({ top: 900, bottom: 0 }, 780).top).toBe(390)
  })
})

describe('measure()', () => {
  it('reads the chip row and the chrome below the map, both on a laid-out page', () => {
    expect(measureInsets(box({ bottom: 96 }), box({ top: 740 }), 780)).toEqual({ top: 96, bottom: 40 })
  })

  it('measures nothing on a page that is kept alive but away: its boxes are detached and read zero', () => {
    expect(measureInsets(box({ width: 0, height: 0 }), box({ width: 0, height: 0 }), 780)).toBeNull()
    expect(measureInsets(null, null, 780)).toBeNull()
    expect(measureInsets(box({ bottom: 96 }), null, 780)).toBeNull()
    // Not mid-reflow either: a viewport of zero is no viewport.
    expect(measureInsets(box({ bottom: 96 }), box({ top: 740 }), 0)).toBeNull()
  })

  it('measures nothing when iOS hands out NaN for a box it has none for', () => {
    expect(measureInsets(box({ bottom: Number.NaN }), box({ top: 740 }), 780)).toBeNull()
    expect(measureInsets(box({ bottom: 96 }), box({ top: Number.NaN }), 780)).toBeNull()
    expect(measureInsets(box({ bottom: 96 }), box({ top: 740 }), Number.NaN)).toBeNull()
  })

  it('keeps the value it had for a page it cannot measure, and takes the new one otherwise', () => {
    const had = { top: 96, bottom: 40 }
    // Back from another tab, the page is detached until it is laid out again: the zeros are no measurement.
    expect(keepInsets(had, box({ width: 0, height: 0 }), box({ width: 0, height: 0 }), 780)).toEqual(had)
    expect(keepInsets(had, null, null, 780)).toEqual(had)
    expect(keepInsets(had, box({ bottom: 120 }), box({ top: 700 }), 780)).toEqual({ top: 120, bottom: 80 })
  })

  it('never reports chrome below the viewport, and never more than half of it', () => {
    // The toolbar pushed the chrome under the screen (Sentry 2026-10-31): nothing to keep clear, not a negative.
    expect(measureInsets(box({ bottom: 96 }), box({ top: 900 }), 780)).toEqual({ top: 96, bottom: 0 })
    expect(measureInsets(box({ bottom: 900 }), box({ top: 740 }), 780)).toEqual({ top: 390, bottom: 40 })
  })
})

async function canvas(insets: { top: number; bottom: number }) {
  const wrapper = mount(MapCanvas, {
    props: { members: [], camera: null, insets, dropFirst: false, lonely: false },
    global: { plugins: [createPinia()], components: { MapPin: { template: '<div />' } } },
    attachTo: document.body,
  })
  await flushPromises()
  return wrapper
}

describe('MapCanvas and MapLibre', () => {
  it('opens with a padding MapLibre can take, even from a bad measurement', async () => {
    const wrapper = await canvas({ top: Number.NaN, bottom: -60 })
    expect(heard.refuse).toEqual([])
    expect(heard.padding).toEqual([{ top: 0, bottom: 0, left: 0, right: 0 }])
    wrapper.unmount()
  })

  it('keeps every later camera move finite and above zero', async () => {
    const wrapper = await canvas({ top: 96, bottom: 60 })
    await wrapper.setProps({ insets: { top: -1, bottom: Number.NaN } })
    await flushPromises()
    expect(heard.refuse).toEqual([])
    expect(heard.padding.at(-1)).toEqual({ top: 0, bottom: 0, left: 0, right: 0 })
    wrapper.unmount()
  })
})
