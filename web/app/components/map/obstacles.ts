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
 */

export const OBSTACLE_SOURCE = 'trappist-faces'
export const OBSTACLE_LAYER = 'trappist-faces'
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

/** Adds the source, the transparent icon and the layer on top. Once the style is loaded. */
export function addObstacles(map: MapLibreMap, points: LngLat[]) {
  if (map.getSource(OBSTACLE_SOURCE)) return
  if (!map.hasImage(OBSTACLE_IMAGE)) {
    map.addImage(OBSTACLE_IMAGE, {
      width: OBSTACLE_SIZE,
      height: OBSTACLE_SIZE,
      data: new Uint8Array(OBSTACLE_SIZE * OBSTACLE_SIZE * 4),
    })
  }
  map.addSource(OBSTACLE_SOURCE, { type: 'geojson', data: obstacleData(points) })
  map.addLayer({
    id: OBSTACLE_LAYER,
    type: 'symbol',
    source: OBSTACLE_SOURCE,
    layout: {
      'icon-image': OBSTACLE_IMAGE,
      'icon-allow-overlap': true,
      'icon-ignore-placement': false,
      'icon-padding': 0,
    },
  })
}

/** Moves the obstacles to where the markers are now; nothing before the style is loaded. */
export function setObstacles(map: MapLibreMap, points: LngLat[]) {
  const source = map.getSource<GeoJSONSource>(OBSTACLE_SOURCE)
  source?.setData(obstacleData(points))
}
