export type TrackingAccuracyMode = 'saver' | 'balanced' | 'high';

export interface TrackingProfileConfig {
  mode: TrackingAccuracyMode;
  label: string;
  time_interval_ms: number;
  distance_interval_m: number;
  max_accuracy_m: number;
  min_move_m: number;
  deferred_interval_ms: number;
  deferred_distance_m: number;
  pauses_automatically: boolean;
}

export const default_tracking_mode: TrackingAccuracyMode = 'saver';

export const tracking_profiles: Record<TrackingAccuracyMode, TrackingProfileConfig> = {
  saver: {
    mode: 'saver',
    label: 'Saver',
    time_interval_ms: 20_000,
    distance_interval_m: 30,
    max_accuracy_m: 65,
    min_move_m: 25,
    deferred_interval_ms: 60_000,
    deferred_distance_m: 100,
    pauses_automatically: true,
  },
  balanced: {
    mode: 'balanced',
    label: 'Balanced',
    time_interval_ms: 8_000,
    distance_interval_m: 15,
    max_accuracy_m: 40,
    min_move_m: 12,
    deferred_interval_ms: 30_000,
    deferred_distance_m: 50,
    pauses_automatically: true,
  },
  high: {
    mode: 'high',
    label: 'High',
    time_interval_ms: 4_000,
    distance_interval_m: 10,
    max_accuracy_m: 25,
    min_move_m: 8,
    deferred_interval_ms: 15_000,
    deferred_distance_m: 25,
    pauses_automatically: false,
  },
};

export function normalizeTrackingMode(raw: string | null | undefined): TrackingAccuracyMode {
  if (raw === 'saver' || raw === 'balanced' || raw === 'high') {
    return raw;
  }
  // Map legacy 'best' setting to battery-friendlier 'high' instead of BestForNavigation.
  if (raw === 'best') {
    return 'high';
  }
  return default_tracking_mode;
}

export interface RawLocationFix {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  altitude: number | null;
  speed: number | null;
  timestamp_ms: number;
}

export interface TrackFilterAnchor {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  timestamp_ms: number;
}

export interface TrackFilterState {
  last_accepted: TrackFilterAnchor | null;
  pending_jump: TrackFilterAnchor | null;
}

export type TrackRejectReason =
  | 'invalid_coords'
  | 'stale_timestamp'
  | 'low_accuracy'
  | 'stationary'
  | 'spike_pending';

export type PredictedMotionState =
  | 'off'
  | 'searching'
  | 'stationary'
  | 'walking'
  | 'cycling'
  | 'driving'
  | 'flying';

export function predictMotionState(input: {
  enabled: boolean;
  speed_mps: number | null;
  reason?: TrackRejectReason;
  has_fix: boolean;
  distance_m?: number;
  dt_ms?: number;
}): PredictedMotionState {
  if (!input.enabled) return 'off';
  if (!input.has_fix) return 'searching';
  if (input.reason === 'stationary') return 'stationary';

  let speed_kmh: number | null = null;
  if (typeof input.speed_mps === 'number' && Number.isFinite(input.speed_mps) && input.speed_mps >= 0) {
    speed_kmh = input.speed_mps * 3.6;
  } else if (
    typeof input.distance_m === 'number' &&
    typeof input.dt_ms === 'number' &&
    input.dt_ms > 0
  ) {
    speed_kmh = (input.distance_m / (input.dt_ms / 1000)) * 3.6;
  }

  if (speed_kmh === null || !Number.isFinite(speed_kmh) || speed_kmh < 1) {
    return 'stationary';
  }
  if (speed_kmh < 8) return 'walking';
  if (speed_kmh < 25) return 'cycling';
  if (speed_kmh < 160) return 'driving';
  return 'flying';
}

export function formatAccuracyText(accuracy_m: number | null): string {
  if (typeof accuracy_m !== 'number' || !Number.isFinite(accuracy_m) || accuracy_m < 0) {
    return '—';
  }
  const rounded = Math.round(accuracy_m);
  if (rounded <= 15) return `±${rounded}m`;
  if (rounded <= 40) return `±${rounded}m`;
  return `±${rounded}m`;
}

export function getAccuracyTone(accuracy_m: number | null): 'good' | 'fair' | 'weak' | 'unknown' {
  if (typeof accuracy_m !== 'number' || !Number.isFinite(accuracy_m) || accuracy_m < 0) {
    return 'unknown';
  }
  if (accuracy_m <= 15) return 'good';
  if (accuracy_m <= 40) return 'fair';
  return 'weak';
}

export interface TrackFilterDecision {
  accept: boolean;
  reason?: TrackRejectReason;
  new_segment: boolean;
  point?: {
    latitude: number;
    longitude: number;
    accuracy: number | null;
    altitude: number | null;
    speed: number | null;
    timestamp_ms: number;
  };
  next_state: TrackFilterState;
}

export function createEmptyTrackFilterState(): TrackFilterState {
  return { last_accepted: null, pending_jump: null };
}

const earth_radius_m = 6_371_000;
const max_surface_speed_mps = 85; // ~306 km/h generous ceiling before spike check
const jump_confirm_radius_m = 450;
const gap_time_ms = 5 * 60 * 1000; // 5 minutes
const gap_distance_m = 1_500;
const stale_tolerance_ms = 45_000;

export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const to_rad = Math.PI / 180;
  const d_lat = (lat2 - lat1) * to_rad;
  const d_lon = (lon2 - lon1) * to_rad;
  const a =
    Math.sin(d_lat / 2) * Math.sin(d_lat / 2) +
    Math.cos(lat1 * to_rad) *
      Math.cos(lat2 * to_rad) *
      Math.sin(d_lon / 2) *
      Math.sin(d_lon / 2);
  return earth_radius_m * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function isValidCoordinate(lat: number, lon: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return false;
  // Filter null-island glitches emitted by uninitialized GPS chips.
  if (Math.abs(lat) < 0.0001 && Math.abs(lon) < 0.0001) return false;
  return true;
}

/**
 * Pure smart GPS filter prioritizing battery, accuracy, and clean routes:
 * - Rejects invalid/null-island coords and stale/out-of-order fixes.
 * - Rejects low-accuracy cell-tower fixes beyond the mode threshold.
 * - Drops stationary jitter within max(min_move_m, accuracy * 0.65).
 * - Rejects impossible teleport spikes until confirmed by a second nearby fix.
 * - Flags new segments across long time/distance gaps (tunnels, subways, flights).
 * - Applies gentle accuracy-weighted smoothing on short moves.
 */
export function evaluateTrackFix(
  state: TrackFilterState,
  fix: RawLocationFix,
  mode: TrackingAccuracyMode,
): TrackFilterDecision {
  const profile = tracking_profiles[mode];
  const timestamp_ms = Number.isFinite(fix.timestamp_ms) && fix.timestamp_ms > 0
    ? fix.timestamp_ms
    : Date.now();
  const accuracy =
    typeof fix.accuracy === 'number' && Number.isFinite(fix.accuracy) && fix.accuracy >= 0
      ? fix.accuracy
      : null;

  if (!isValidCoordinate(fix.latitude, fix.longitude)) {
    return { accept: false, reason: 'invalid_coords', new_segment: false, next_state: state };
  }

  if (accuracy !== null && accuracy > profile.max_accuracy_m) {
    return { accept: false, reason: 'low_accuracy', new_segment: false, next_state: state };
  }

  const prev = state.last_accepted;
  if (!prev) {
    const anchor: TrackFilterAnchor = {
      latitude: fix.latitude,
      longitude: fix.longitude,
      accuracy,
      timestamp_ms,
    };
    return {
      accept: true,
      new_segment: true,
      point: {
        latitude: fix.latitude,
        longitude: fix.longitude,
        accuracy,
        altitude: fix.altitude,
        speed: fix.speed,
        timestamp_ms,
      },
      next_state: { last_accepted: anchor, pending_jump: null },
    };
  }

  const dt_ms = timestamp_ms - prev.timestamp_ms;
  if (dt_ms <= 0 || dt_ms < -stale_tolerance_ms) {
    return { accept: false, reason: 'stale_timestamp', new_segment: false, next_state: state };
  }

  const distance_m = haversineMeters(
    prev.latitude,
    prev.longitude,
    fix.latitude,
    fix.longitude,
  );
  const dt_s = Math.max(0.5, dt_ms / 1000);
  const implied_speed_mps = distance_m / dt_s;

  // Reject sudden teleport spikes unless a second consecutive fix lands nearby (e.g. subway exit / flight landing).
  if (dt_ms < 60_000 && implied_speed_mps > max_surface_speed_mps) {
    const pending = state.pending_jump;
    const confirmed =
      pending !== null &&
      haversineMeters(pending.latitude, pending.longitude, fix.latitude, fix.longitude) <=
        jump_confirm_radius_m;

    if (!confirmed) {
      return {
        accept: false,
        reason: 'spike_pending',
        new_segment: false,
        next_state: {
          last_accepted: prev,
          pending_jump: {
            latitude: fix.latitude,
            longitude: fix.longitude,
            accuracy,
            timestamp_ms,
          },
        },
      };
    }

    const confirmed_anchor: TrackFilterAnchor = {
      latitude: fix.latitude,
      longitude: fix.longitude,
      accuracy,
      timestamp_ms,
    };
    return {
      accept: true,
      new_segment: distance_m > gap_distance_m,
      point: {
        latitude: fix.latitude,
        longitude: fix.longitude,
        accuracy,
        altitude: fix.altitude,
        speed: fix.speed,
        timestamp_ms,
      },
      next_state: { last_accepted: confirmed_anchor, pending_jump: null },
    };
  }

  const deadband_m = Math.max(
    profile.min_move_m,
    accuracy !== null ? accuracy * 0.65 : 0,
  );
  if (distance_m < deadband_m) {
    return {
      accept: false,
      reason: 'stationary',
      new_segment: false,
      next_state: { last_accepted: prev, pending_jump: null },
    };
  }

  const new_segment = dt_ms > gap_time_ms || distance_m > gap_distance_m;

  // Gentle accuracy-weighted smoothing on short surface steps keeps trails clean without lagging turns.
  let out_lat = fix.latitude;
  let out_lon = fix.longitude;
  if (!new_segment && distance_m < 80 && accuracy !== null && prev.accuracy !== null) {
    const cur_w = 1 / Math.max(25, accuracy * accuracy);
    const prev_w = 1 / Math.max(25, prev.accuracy * prev.accuracy);
    const blend = Math.min(0.32, (prev_w / (cur_w + prev_w)) * 0.45);
    out_lat = prev.latitude * blend + fix.latitude * (1 - blend);
    out_lon = prev.longitude * blend + fix.longitude * (1 - blend);
  }

  const next_anchor: TrackFilterAnchor = {
    latitude: out_lat,
    longitude: out_lon,
    accuracy,
    timestamp_ms,
  };

  return {
    accept: true,
    new_segment,
    point: {
      latitude: out_lat,
      longitude: out_lon,
      accuracy,
      altitude: fix.altitude,
      speed: fix.speed,
      timestamp_ms,
    },
    next_state: { last_accepted: next_anchor, pending_jump: null },
  };
}
