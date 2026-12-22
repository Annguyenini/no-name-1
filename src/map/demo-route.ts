import { computeCameraPose, interpolateRoute } from './camera-engine';
import type { CameraPose, Coordinate, FocusTarget } from './camera-engine';

// Synthetic preview only. Never represented as the user's recorded trip or GPS history.
export const demo_route: Coordinate[] = [
  [-122.485, 37.795],
  [-122.482, 37.797],
  [-122.479, 37.799],
  [-122.476, 37.801],
  [-122.473, 37.803],
  [-122.470, 37.805],
  [-122.467, 37.807],
  [-122.464, 37.809],
  [-122.461, 37.811],
  [-122.458, 37.813],
  [-122.455, 37.815],
  [-122.452, 37.817]
];

export const demo_route_geojson: GeoJSON.Feature<GeoJSON.LineString> = {
  type: 'Feature',
  properties: {},
  geometry: { type: 'LineString', coordinates: demo_route },
};

export type DemoCardImageKey = 'demo-card-1' | 'demo-card-2' | 'demo-card-3';

export interface DemoPhotoCard extends FocusTarget {
  image_key: DemoCardImageKey;
}

export function routePosition(progress: number): Coordinate {
  return interpolateRoute(demo_route, progress);
}

// Photo cards sit directly ON the road along `demo_route`.
export const demo_cards: DemoPhotoCard[] = [
  { id: 'card-1', coordinate: routePosition(0.16), focus_radius_meters: 320, image_key: 'demo-card-1' },
  { id: 'card-2', coordinate: routePosition(0.34), focus_radius_meters: 320, image_key: 'demo-card-2' },
  { id: 'card-3', coordinate: routePosition(0.52), focus_radius_meters: 320, image_key: 'demo-card-3' },
  { id: 'card-4', coordinate: routePosition(0.70), focus_radius_meters: 320, image_key: 'demo-card-1' },
  { id: 'card-5', coordinate: routePosition(0.88), focus_radius_meters: 320, image_key: 'demo-card-2' },
];

export const demo_cards_geojson: GeoJSON.FeatureCollection<GeoJSON.Point> = {
  type: 'FeatureCollection',
  features: demo_cards.map(card => ({
    type: 'Feature',
    id: card.id,
    properties: { id: card.id, image_key: card.image_key },
    geometry: { type: 'Point', coordinates: card.coordinate },
  })),
};

export function cinematicCamera(progress: number): CameraPose {
  return computeCameraPose(demo_route, demo_cards, progress);
}
