import type { Coordinate } from './types';

const earth_radius_meters = 6371000;

export function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function toDegrees(rad: number): number {
  return (rad * 180) / Math.PI;
}

// Linearly interpolates a position along a polyline route for progress in [0, 1].
export function interpolateRoute(route: Coordinate[], progress: number): Coordinate {
  if (route.length === 0) return [0, 0];
  if (route.length === 1) return route[0];
  const index = Math.min(1, Math.max(0, progress)) * (route.length - 1);
  const start = Math.min(route.length - 2, Math.floor(index));
  const fraction = index - start;
  return [
    route[start][0] + (route[start + 1][0] - route[start][0]) * fraction,
    route[start][1] + (route[start + 1][1] - route[start][1]) * fraction,
  ];
}

// Great-circle distance between two coordinates (meters).
export function distanceMeters(from: Coordinate, to: Coordinate): number {
  const lat_diff = toRadians(to[1] - from[1]);
  const lon_diff = toRadians(to[0] - from[0]);
  const lat1 = toRadians(from[1]);
  const lat2 = toRadians(to[1]);
  const a = Math.sin(lat_diff / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(lon_diff / 2) ** 2;
  return 2 * earth_radius_meters * Math.asin(Math.sqrt(a));
}

// Forward azimuth / compass angle (0°–360°) from `from` → `to`.
export function computeBearing(from: Coordinate, to: Coordinate): number {
  const lon_diff = toRadians(to[0] - from[0]);
  const lat1 = toRadians(from[1]);
  const lat2 = toRadians(to[1]);
  const y = Math.sin(lon_diff) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(lon_diff);
  return (toDegrees(Math.atan2(y, x)) + 360) % 360;
}

// Projects a destination coordinate `distance_meters` from `origin` along `bearing_deg`.
export function offsetPoint(origin: Coordinate, bearing_deg: number, distance_meters: number): Coordinate {
  const bearing = toRadians(bearing_deg);
  const angular_distance = distance_meters / earth_radius_meters;
  const lat1 = toRadians(origin[1]);
  const lon1 = toRadians(origin[0]);
  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angular_distance) +
    Math.cos(lat1) * Math.sin(angular_distance) * Math.cos(bearing),
  );
  const lon2 = lon1 + Math.atan2(
    Math.sin(bearing) * Math.sin(angular_distance) * Math.cos(lat1),
    Math.cos(angular_distance) - Math.sin(lat1) * Math.sin(lat2),
  );
  return [toDegrees(lon2), toDegrees(lat2)];
}

export function shortestAngleDiff(from: number, to: number): number {
  return ((to - from + 540) % 360) - 180;
}

export function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
