import { reactive, shallowRef } from 'vue'

/**
 * The square crop of the photo step (SPEC.md §4.2, field 0), split in two:
 * pure geometry that Vitest checks (`tests/crop.test.ts`) and a native port
 * can copy line by line, and `useCrop()`, the pointer handling on top of it.
 *
 * The model: a square viewport of `viewport` CSS pixels. The image is drawn at
 * `coverScale × zoom`, so at zoom 1 its short side exactly fills the square.
 * `x`/`y` are where the image's top-left corner sits relative to the
 * viewport's; the image always covers the whole square, so both are ≤ 0.
 */

export type Size = { width: number; height: number }
export type CropState = { zoom: number; x: number; y: number }
export type CropRect = { x: number; y: number; size: number }
export type Point = { x: number; y: number }

/** How far in a member may zoom: four times the cover size. */
export const MAX_ZOOM = 4
/** The longest side the uploaded photo may have (SPEC.md §4.2: ≤ 1024 px). */
export const OUTPUT_MAX = 1024
/** JPEG quality of the upload: 1024² lands around 150–300 kB, far below the bucket's 2 MB. */
export const OUTPUT_QUALITY = 0.86

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** The scale at which the image's short side fills the square. */
export function coverScale(image: Size, viewport: number): number {
  return viewport / Math.min(image.width, image.height)
}

export function clampZoom(zoom: number): number {
  return clamp(zoom, 1, MAX_ZOOM)
}

/** Moves the image back so it covers the square again; the zoom is clamped too. */
export function clampPan(state: CropState, image: Size, viewport: number): CropState {
  const zoom = clampZoom(state.zoom)
  const scale = coverScale(image, viewport) * zoom
  const width = image.width * scale
  const height = image.height * scale
  return {
    zoom,
    x: clamp(state.x, viewport - width, 0),
    y: clamp(state.y, viewport - height, 0),
  }
}

/** Zoom 1, centred: the largest square in the middle of the picture. */
export function initialCrop(image: Size, viewport: number): CropState {
  const scale = coverScale(image, viewport)
  return {
    zoom: 1,
    x: (viewport - image.width * scale) / 2,
    y: (viewport - image.height * scale) / 2,
  }
}

export function panBy(
  state: CropState,
  dx: number,
  dy: number,
  image: Size,
  viewport: number,
): CropState {
  return clampPan({ ...state, x: state.x + dx, y: state.y + dy }, image, viewport)
}

/**
 * Zooms while the point under `focus` (viewport coordinates: a pinch's middle,
 * the mouse, the square's centre for the slider) stays where it is.
 */
export function zoomAround(
  state: CropState,
  zoom: number,
  focus: Point,
  image: Size,
  viewport: number,
): CropState {
  const next = clampZoom(zoom)
  const ratio = next / state.zoom
  return clampPan(
    {
      zoom: next,
      x: focus.x - (focus.x - state.x) * ratio,
      y: focus.y - (focus.y - state.y) * ratio,
    },
    image,
    viewport,
  )
}

/** The square to cut out of the original picture, in its own pixels. */
export function cropRect(state: CropState, image: Size, viewport: number): CropRect {
  const { zoom, x, y } = clampPan(state, image, viewport)
  const scale = coverScale(image, viewport) * zoom
  const size = Math.min(viewport / scale, image.width, image.height)
  return {
    x: clamp(-x / scale, 0, image.width - size),
    y: clamp(-y / scale, 0, image.height - size),
    size,
  }
}

/** The side of the uploaded square: the cut-out's own pixels, at most `OUTPUT_MAX`. Never upscaled. */
export function outputSide(cropSize: number, max = OUTPUT_MAX): number {
  return Math.max(1, Math.min(max, Math.floor(cropSize)))
}

/** The distance and middle of two touches, for the pinch. */
export function pinch(a: Point, b: Point): { distance: number; middle: Point } {
  return {
    distance: Math.hypot(a.x - b.x, a.y - b.y),
    middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
  }
}

// ------------------------------------------------------------- the browser half

/** Decodes a picked file into an image the canvas can draw (EXIF orientation applied by the browser). */
export function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('unreadable image'))
    }
    image.src = url
  })
}

/** Cuts the square out, scales it to ≤ 1024 px and encodes it as JPEG. */
export function renderCrop(image: CanvasImageSource, rect: CropRect): Promise<Blob> {
  const side = outputSide(rect.size)
  const canvas = document.createElement('canvas')
  canvas.width = side
  canvas.height = side
  const context = canvas.getContext('2d')
  if (!context) return Promise.reject(new Error('no canvas'))
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, rect.x, rect.y, rect.size, rect.size, 0, 0, side, side)
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('encoding failed'))),
      'image/jpeg',
      OUTPUT_QUALITY,
    ),
  )
}

/**
 * Pan with one finger or the mouse, pinch with two, the wheel and a slider for
 * the zoom. `viewport()` is read on every gesture, so a rotated phone keeps
 * working; `image` is set when a picture is opened.
 */
export function useCrop(viewport: () => number) {
  const state = reactive<CropState>({ zoom: 1, x: 0, y: 0 })
  const image = shallowRef<Size | null>(null)
  const pointers = new Map<number, Point>()
  let lastPinch: { distance: number; middle: Point } | null = null

  function set(next: CropState) {
    state.zoom = next.zoom
    state.x = next.x
    state.y = next.y
  }

  function open(size: Size) {
    image.value = size
    pointers.clear()
    lastPinch = null
    set(initialCrop(size, viewport()))
  }

  function local(event: PointerEvent | WheelEvent): Point {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
    return { x: event.clientX - box.left, y: event.clientY - box.top }
  }

  function onPointerDown(event: PointerEvent) {
    ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
    pointers.set(event.pointerId, local(event))
    lastPinch = null
  }

  function onPointerMove(event: PointerEvent) {
    if (!image.value || !pointers.has(event.pointerId)) return
    const picture = image.value
    const previous = pointers.get(event.pointerId)!
    const point = local(event)
    pointers.set(event.pointerId, point)
    const size = viewport()

    if (pointers.size === 1) {
      set(panBy(state, point.x - previous.x, point.y - previous.y, picture, size))
      return
    }
    const [a, b] = [...pointers.values()]
    const now = pinch(a!, b!)
    if (lastPinch && lastPinch.distance > 0) {
      const factor = now.distance / lastPinch.distance
      const zoomed = zoomAround(state, state.zoom * factor, now.middle, picture, size)
      const dx = now.middle.x - lastPinch.middle.x
      const dy = now.middle.y - lastPinch.middle.y
      set(panBy(zoomed, dx, dy, picture, size))
    }
    lastPinch = now
  }

  function onPointerUp(event: PointerEvent) {
    pointers.delete(event.pointerId)
    lastPinch = null
  }

  function onWheel(event: WheelEvent) {
    if (!image.value) return
    event.preventDefault()
    const factor = Math.exp(-event.deltaY / 400)
    set(zoomAround(state, state.zoom * factor, local(event), image.value, viewport()))
  }

  /** The square changed size (rotation, a resized window): the same crop, scaled along. */
  function resize(from: number, to: number) {
    if (!image.value || from <= 0 || to <= 0 || from === to) return
    const ratio = to / from
    set(clampPan({ zoom: state.zoom, x: state.x * ratio, y: state.y * ratio }, image.value, to))
  }

  /** The slider: zooms around the square's centre. */
  function setZoom(zoom: number) {
    if (!image.value) return
    const size = viewport()
    set(zoomAround(state, zoom, { x: size / 2, y: size / 2 }, image.value, size))
  }

  function rect(): CropRect | null {
    return image.value ? cropRect(state, image.value, viewport()) : null
  }

  /** Where and how large to draw the picture in the square, in CSS pixels. */
  function placement() {
    const picture = image.value
    if (!picture) return null
    const scale = coverScale(picture, viewport()) * state.zoom
    return { x: state.x, y: state.y, width: picture.width * scale, height: picture.height * scale }
  }

  return {
    state,
    open,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onWheel,
    resize,
    setZoom,
    rect,
    placement,
  }
}
