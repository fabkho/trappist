import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import type { LngLat } from './geo'

/**
 * Place names never sit under a face (docs/DESIGN.md §8). The faces are HTML
 * markers, which MapLibre's label placement cannot see, so every face and
 * every cluster also stands on the map as an invisible obstacle: one point per
 * marker in a GeoJSON source, drawn by a symbol layer with a transparent icon
 * the size of a marker with its ring. The layer lies above the place names, so
 * its icons are placed first; they may overlap each other
 * (`icon-allow-overlap`) but still take up room (`icon-ignore-placement`
 * false), and MapLibre hides any name that would overlap one. When the faces
 * move (another zoom folds them differently, the filter changes) the points
 * move with them, and a name that is free again comes back.
 *
 * The chips float over the top of the map the same way, and no name should lie
 * under them either. They stay put on the screen while the map moves, so their
 * obstacles (a second source and layer) are a grid of points over the strip
 * they take, carried back under it each time the map moves.
 */

export const OBSTACLE_SOURCE = 'trappist-faces'
export const OBSTACLE_LAYER = 'trappist-faces'
/** The same, for the chrome that floats over the top of the map (the filter chips). */
export const SHELTER_SOURCE = 'trappist-chrome'
export const SHELTER_LAYER = 'trappist-chrome'
const OBSTACLE_IMAGE = 'trappist-face'

/** A marker is 40 with a 2 px ring and its shadow: 48 keeps names a hair clear of it. */
export const OBSTACLE_SIZE = 48

type Obstacles = {
  type: 'FeatureCollection'
  features: { type: 'Feature'; properties: Record<string, never>; geometry: { type: 'Point'; coordinates: LngLat } }[]
}

export function obstacleData(points: LngLat[]): Obstacles {
  return {
    type: 'FeatureCollection',
    features: points.map((coordinates) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates } })),
  }
}

/**
 * Screen points whose obstacles cover a strip at the top of the map, `height`
 * px high and `width` wide, edge to edge: a grid of `OBSTACLE_SIZE` squares
 * whose last row ends exactly at `height`. Nothing for no strip.
 */
export function shelterGrid(width: number, height: number): { x: number; y: number }[] {
  if (width <= 0 || height <= 0) return []
  const cols = Math.ceil(width / OBSTACLE_SIZE)
  const rows = Math.ceil(height / OBSTACLE_SIZE)
  const half = OBSTACLE_SIZE / 2
  const points: { x: number; y: number }[] = []
  for (let r = 0; r < rows; r++) {
    const y = height - half - r * OBSTACLE_SIZE
    for (let c = 0; c < cols; c++) {
      // Spread evenly, the outer squares flush with the edges.
      const x = cols === 1 ? width / 2 : half + (c * (width - OBSTACLE_SIZE)) / (cols - 1)
      points.push({ x, y })
    }
  }
  return points
}

/** Adds the sources, the transparent icon and the layers on top. Once the style is loaded. */
export function addObstacles(map: MapLibreMap, faces: LngLat[], shelter: LngLat[]) {
  if (map.getSource(OBSTACLE_SOURCE)) return
  if (!map.hasImage(OBSTACLE_IMAGE)) {
    map.addImage(OBSTACLE_IMAGE, {
      width: OBSTACLE_SIZE,
      height: OBSTACLE_SIZE,
      data: new Uint8Array(OBSTACLE_SIZE * OBSTACLE_SIZE * 4),
    })
  }
  const layer = (id: string, source: string) =>
    map.addLayer({
      id,
      type: 'symbol',
      source,
      layout: {
        'icon-image': OBSTACLE_IMAGE,
        'icon-allow-overlap': true,
        'icon-ignore-placement': false,
        'icon-padding': 0,
      },
    })
  map.addSource(OBSTACLE_SOURCE, { type: 'geojson', data: obstacleData(faces) })
  map.addSource(SHELTER_SOURCE, { type: 'geojson', data: obstacleData(shelter) })
  layer(OBSTACLE_LAYER, OBSTACLE_SOURCE)
  layer(SHELTER_LAYER, SHELTER_SOURCE)
}

/** Moves the obstacles to where the markers are now; nothing before the style is loaded. */
export function setObstacles(map: MapLibreMap, points: LngLat[]) {
  map.getSource<GeoJSONSource>(OBSTACLE_SOURCE)?.setData(obstacleData(points))
}

/** Moves the chrome's obstacles under the chrome again (the map moved under it). */
export function setShelter(map: MapLibreMap, points: LngLat[]) {
  map.getSource<GeoJSONSource>(SHELTER_SOURCE)?.setData(obstacleData(points))
}
