import type { RouteTimeline } from './geo-math';

export type Coordinate = [longitude: number, latitude: number];

export interface FocusTarget {
  id: string;
  coordinate: Coordinate;
  focus_radius_meters: number;
}

export interface CameraPose {
  centerCoordinate: Coordinate;
  zoomLevel: number;
  pitch: number;
  heading: number;
  focus_target_id: string | null;
}

export interface CameraEngineConfig {
  cruise_zoom: number;
  focus_zoom_delta: number;
  cruise_pitch: number;
  focus_pitch_delta: number;
  orbit_distance_meters: number;
  sweep_angle_deg: number;
  lookahead_progress: number;
  focus_ease_inner: number;
  focus_ease_outer: number;
  wander_strength: number;
  long_segment_threshold_meters?: number;
  max_large_segment_seconds?: number;
  card_dwell_seconds?: number;
  dwell_mask?: boolean[];
  timeline?: RouteTimeline;
}
