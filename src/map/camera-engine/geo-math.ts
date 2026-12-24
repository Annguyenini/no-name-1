import type { Coordinate } from './types';

export interface RouteSample {
  coordinate: Coordinate;
  segment_length_meters: number;
  segment_fraction: number;
}

export interface RouteTimeline {
  route: Coordinate[];
  raw_lengths_meters: number[];
  segment_durations_seconds: number[];
  dwell_seconds: number[];
  total_duration_seconds: number;
}

export interface RouteTimingOptions {
  long_segment_threshold_meters?: number;
  max_large_segment_seconds?: number;
  card_dwell_seconds?: number;
  dwell_mask?: boolean[];
  timeline?: RouteTimeline;
}

const earth_radius_meters = 6371000;
export const default_long_segment_meters = 2000;
export const default_max_large_segment_seconds = 12;
export const default_card_dwell_seconds = 2;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function toDegrees(rad: number): number {
  return (rad * 180) / Math.PI;
}

// Builds a bottom-up timeline where each segment has its own duration in seconds:
// - Normal legs (< threshold): distance / 150 m/s, clamped to [1.5s, 6s]
// - Long legs (>= threshold): smooth log curve, clamped to [5s, max_large_segment_seconds]
// - Dwell: optional pause (default 2s) at each stop where dwell_mask[i] is true
export function buildRouteTimeline(
  route: Coordinate[],
  dwell_mask?: boolean[],
  options: Omit<RouteTimingOptions, 'dwell_mask' | 'timeline'> = {},
): RouteTimeline {
  if (route.length < 2) {
    return {
      route,
      raw_lengths_meters: [],
      segment_durations_seconds: [],
      dwell_seconds: route.map((_, i) => (dwell_mask?.[i] ? (options.card_dwell_seconds ?? default_card_dwell_seconds) : 0)),
      total_duration_seconds: 0,
    };
  }

  const threshold = options.long_segment_threshold_meters ?? default_long_segment_meters;
  const max_long_seconds = options.max_large_segment_seconds ?? default_max_large_segment_seconds;
  const dwell_sec = options.card_dwell_seconds ?? default_card_dwell_seconds;

  const raw_lengths_meters: number[] = [];
  const segment_durations_seconds: number[] = [];
  for (let i = 1; i < route.length; i++) {
    const meters = distanceMeters(route[i - 1], route[i]);
    raw_lengths_meters.push(meters);
    if (meters >= threshold) {
      const log_seconds = 4 + Math.log10(Math.max(1, meters) / 1000) * 3;
      segment_durations_seconds.push(clamp(log_seconds, 5, max_long_seconds));
    } else if (meters <= 0) {
      segment_durations_seconds.push(0.5);
    } else {
      segment_durations_seconds.push(clamp(meters / 150, 1.5, 6));
    }
  }

  const dwell_seconds = route.map((_, i) => (dwell_mask?.[i] ? dwell_sec : 0));
  const total_duration_seconds =
    segment_durations_seconds.reduce((sum, s) => sum + s, 0) +
    dwell_seconds.reduce((sum, s) => sum + s, 0);

  return {
    route,
    raw_lengths_meters,
    segment_durations_seconds,
    dwell_seconds,
    total_duration_seconds,
  };
}

// Samples a coordinate plus current segment length and fraction (0..1) along a route
// using the bottom-up `RouteTimeline`.
export function sampleRouteSegment(
  route: Coordinate[],
  progress: number,
  options: RouteTimingOptions = {},
): RouteSample {
  if (route.length === 0) {
    return { coordinate: [0, 0], segment_length_meters: 0, segment_fraction: 0 };
  }
  if (route.length === 1) {
    return { coordinate: route[0], segment_length_meters: 0, segment_fraction: 0 };
  }

  const timeline =
    options.timeline ?? buildRouteTimeline(route, options.dwell_mask, options);
  const clamped = clamp(progress, 0, 1);
  if (clamped === 0) {
    return { coordinate: route[0], segment_length_meters: 0, segment_fraction: 0 };
  }
  if (clamped === 1 || timeline.total_duration_seconds <= 0) {
    return {
      coordinate: route[route.length - 1],
      segment_length_meters: 0,
      segment_fraction: 0,
    };
  }

  let remaining = clamped * timeline.total_duration_seconds;
  for (let i = 0; i < route.length; i++) {
    const dwell = timeline.dwell_seconds[i] ?? 0;
    if (dwell > 0) {
      if (remaining <= dwell) {
        return { coordinate: route[i], segment_length_meters: 0, segment_fraction: 0 };
      }
      remaining -= dwell;
    }

    if (i < timeline.segment_durations_seconds.length) {
      const seg_duration = timeline.segment_durations_seconds[i];
      if (remaining <= seg_duration || i === timeline.segment_durations_seconds.length - 1) {
        const fraction = seg_duration <= 0 ? 1 : clamp(remaining / seg_duration, 0, 1);
        return {
          coordinate: [
            route[i][0] + (route[i + 1][0] - route[i][0]) * fraction,
            route[i][1] + (route[i + 1][1] - route[i][1]) * fraction,
          ],
          segment_length_meters: timeline.raw_lengths_meters[i],
          segment_fraction: fraction,
        };
      }
      remaining -= seg_duration;
    }
  }

  return {
    coordinate: route[route.length - 1],
    segment_length_meters: 0,
    segment_fraction: 0,
  };
}

// Interpolates a position along a polyline route for progress in [0, 1].
export function interpolateRoute(
  route: Coordinate[],
  progress: number,
  options: RouteTimingOptions = {},
): Coordinate {
  return sampleRouteSegment(route, progress, options).coordinate;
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
