import {
  computeBearing,
  default_card_dwell_seconds,
  default_long_segment_meters,
  default_max_large_segment_seconds,
  distanceMeters,
  interpolateRoute,
  offsetPoint,
  sampleRouteSegment,
  shortestAngleDiff,
  smoothstep,
} from './geo-math';
import type { CameraEngineConfig, CameraPose, Coordinate, FocusTarget } from './types';

export const default_camera_config: CameraEngineConfig = {
  cruise_zoom: 16.4,
  focus_zoom_delta: 1,
  cruise_pitch: 64,
  focus_pitch_delta: 11,
  orbit_distance_meters: 130,
  sweep_angle_deg: 70,
  lookahead_progress: 0.08,
  focus_ease_inner: 0.15,
  focus_ease_outer: 1,
  wander_strength: 1,
  long_segment_threshold_meters: default_long_segment_meters,
  max_large_segment_seconds: default_max_large_segment_seconds,
  card_dwell_seconds: default_card_dwell_seconds,
};

// Smooth, deterministic pseudo-random drift in [-1, 1] using incommensurate
// sine frequencies so the camera flows organically without frame-to-frame jitter.
function organicDrift(t: number, phase: number): number {
  return (
    Math.sin(t * 2 * Math.PI * 1.13 + phase) * 0.5 +
    Math.sin(t * 2 * Math.PI * 2.71 + phase * 1.7) * 0.3 +
    Math.sin(t * 2 * Math.PI * 4.39 + phase * 2.3) * 0.2
  );
}

/**
 * Two-force camera model (puck pull + target gravity):
 *
 * 1. Camera orbits the moving puck from an angled side/above vantage with
 *    organic procedural drift while keeping the puck centered in view.
 * 2. Each target defines a surrounding sphere (`focus_radius_meters`). When the
 *    puck or camera enters that sphere, target gravity ramps smoothly from
 *    0 → 1 and shifts focus onto the dominant target.
 * 3. Once past the sphere, puck pull dominates again and focus glides back.
 */
export function computeCameraPose(
  route: Coordinate[],
  targets: FocusTarget[],
  progress: number,
  config: Partial<CameraEngineConfig> = {},
): CameraPose {
  const cfg: CameraEngineConfig = { ...default_camera_config, ...config };
  const clamped = Math.min(1, Math.max(0, progress));
  const timing_options = {
    long_segment_threshold_meters: cfg.long_segment_threshold_meters,
    max_large_segment_seconds: cfg.max_large_segment_seconds,
    card_dwell_seconds: cfg.card_dwell_seconds,
    dwell_mask: cfg.dwell_mask,
    timeline: cfg.timeline,
  };
  const sample = sampleRouteSegment(route, clamped, timing_options);
  const puck = sample.coordinate;
  const lookahead = interpolateRoute(route, Math.min(1, clamped + cfg.lookahead_progress), timing_options);
  const route_heading = computeBearing(puck, lookahead);

  const drift_angle = organicDrift(clamped, 0.4) * cfg.sweep_angle_deg * cfg.wander_strength;
  const drift_distance = cfg.orbit_distance_meters + organicDrift(clamped, 2.1) * 45 * cfg.wander_strength;
  const drift_zoom = organicDrift(clamped, 4.2) * 0.45 * cfg.wander_strength;
  const drift_pitch = organicDrift(clamped, 5.7) * 5 * cfg.wander_strength;

  const vantage_bearing = (route_heading + 180 + drift_angle + 360) % 360;
  const camera_position = offsetPoint(puck, vantage_bearing, Math.max(60, drift_distance));
  const puck_heading = computeBearing(camera_position, puck);

  let target_gravity = 0;
  let focus_target: FocusTarget | null = null;
  for (const target of targets) {
    // Measure distance from the puck only so each card triggers one clean
    // pull-in/out instead of firing twice (once for the puck, once for the trailing camera).
    const dist_to_puck = distanceMeters(puck, target.coordinate);

    if (dist_to_puck < target.focus_radius_meters) {
      const normalized = dist_to_puck / target.focus_radius_meters;
      const pull = 1 - smoothstep(cfg.focus_ease_inner, cfg.focus_ease_outer, normalized);
      if (pull > target_gravity) {
        target_gravity = pull;
        focus_target = target;
      }
    }
  }

  const raw_base_zoom = cfg.cruise_zoom + drift_zoom;
  const raw_base_pitch = cfg.cruise_pitch + drift_pitch;

  // On long segments (e.g. flights), smoothly zoom out from 0% -> 50% and back in 50% -> 100%.
  const long_threshold = cfg.long_segment_threshold_meters ?? 2000;
  const is_long_segment = sample.segment_length_meters >= long_threshold;
  const arc = is_long_segment ? Math.sin(sample.segment_fraction * Math.PI) : 0;
  const fit_zoom = is_long_segment
    ? Math.max(2, Math.min(raw_base_zoom - 1.5, 16 - Math.log2(sample.segment_length_meters / 350)))
    : raw_base_zoom;
  const base_zoom = raw_base_zoom + (fit_zoom - raw_base_zoom) * arc;
  const base_pitch = raw_base_pitch * (1 - 0.65 * arc);

  // Dampen target gravity during the middle of a long zoom-out arc.
  target_gravity *= 1 - arc;

  if (!focus_target || target_gravity <= 0) {
    return {
      centerCoordinate: puck,
      zoomLevel: base_zoom,
      pitch: base_pitch,
      heading: puck_heading,
      focus_target_id: null,
    };
  }

  const target_lon = puck[0] + (focus_target.coordinate[0] - puck[0]) * target_gravity;
  const target_lat = puck[1] + (focus_target.coordinate[1] - puck[1]) * target_gravity;
  const target_heading = computeBearing(camera_position, [target_lon, target_lat]);
  const heading = (puck_heading + shortestAngleDiff(puck_heading, target_heading) * target_gravity + 360) % 360;

  return {
    centerCoordinate: [target_lon, target_lat],
    zoomLevel: base_zoom + cfg.focus_zoom_delta * target_gravity,
    pitch: base_pitch + cfg.focus_pitch_delta * target_gravity,
    heading,
    focus_target_id: focus_target.id,
  };
}
