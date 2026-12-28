import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { randomUUID } from 'expo-crypto';
import { useLocalData } from '@/local/LocalDataProvider';
import type { TrackPoint } from '@/local/repository';
import { useProfile } from '@/profile/ProfileProvider';
import { createTripContentCard } from '@/powersync/trip-content';
import { useCurrentTrip } from '@/trips/CurrentTripProvider';
import {
  createEmptyTrackFilterState,
  default_tracking_mode,
  evaluateTrackFix,
  haversineMeters,
  normalizeTrackingMode,
  predictMotionState,
  tracking_profiles,
  type PredictedMotionState,
  type TrackFilterState,
  type TrackingAccuracyMode,
} from './track-filter';
import {
  loadPersistedTrackingState,
  savePersistedTrackingState,
} from './track-persistence';

export type { PredictedMotionState, TrackingAccuracyMode };

export const background_location_task = 'no-name-background-location-task';

const tracking_setting_key = 'location_tracking_enabled';
const tracking_accuracy_key = 'location_tracking_accuracy';

const accuracy_map: Record<TrackingAccuracyMode, Location.Accuracy> = {
  saver: Location.Accuracy.Balanced,
  balanced: Location.Accuracy.High,
  high: Location.Accuracy.High,
};

const activity_type_map: Record<TrackingAccuracyMode, Location.ActivityType> = {
  saver: Location.ActivityType.Other,
  balanced: Location.ActivityType.Fitness,
  high: Location.ActivityType.AutomotiveNavigation,
};

let active_target: {
  enabled: boolean;
  trip_id: string | null;
  owner_id: string | null;
  accuracy_mode: TrackingAccuracyMode;
} = {
  enabled: false,
  trip_id: null,
  owner_id: null,
  accuracy_mode: default_tracking_mode,
};

let active_filter_state: TrackFilterState = createEmptyTrackFilterState();
let on_background_point: ((point: TrackPoint) => void) | null = null;
let on_fix_stats:
  | ((accuracy: number | null, skipped_delta: number, motion_state: PredictedMotionState) => void)
  | null = null;

function toRawFix(location: Location.LocationObject) {
  return {
    latitude: location.coords.latitude,
    longitude: location.coords.longitude,
    accuracy: location.coords.accuracy ?? null,
    altitude: location.coords.altitude ?? null,
    speed: location.coords.speed ?? null,
    timestamp_ms: location.timestamp || Date.now(),
  };
}

async function recordTrackedLocation(
  trip_id: string,
  owner_id: string,
  point_data: {
    latitude: number;
    longitude: number;
    accuracy: number | null;
    altitude: number | null;
    speed: number | null;
    timestamp_ms: number;
  },
): Promise<TrackPoint> {
  const id = randomUUID();
  const recorded_at = new Date(point_data.timestamp_ms).toISOString();
  const point: TrackPoint = {
    id,
    trip_id,
    latitude: point_data.latitude,
    longitude: point_data.longitude,
    accuracy: point_data.accuracy,
    altitude: point_data.altitude,
    speed: point_data.speed,
    recorded_at,
  };

  // Kept as individual trip_content_card rows for now (batch segment sync planned next).
  await createTripContentCard({
    id,
    owner_id,
    trip_id,
    privacy: 'private',
    meta_data: {
      latitude: point.latitude,
      longitude: point.longitude,
      note: null,
      source: 'track',
      captured_at: recorded_at,
    },
  });

  return point;
}

async function processLocationBatch(
  locations: Location.LocationObject[],
  hydrate_if_missing: boolean,
): Promise<void> {
  if (!locations.length) return;

  if (hydrate_if_missing && (!active_target.trip_id || !active_target.owner_id)) {
    const persisted = await loadPersistedTrackingState();
    if (!persisted.enabled || !persisted.trip_id || !persisted.owner_id) {
      return;
    }
    active_target = {
      enabled: persisted.enabled,
      trip_id: persisted.trip_id,
      owner_id: persisted.owner_id,
      accuracy_mode: persisted.accuracy_mode,
    };
    active_filter_state = persisted.filter_state;
  }

  const { trip_id, owner_id, accuracy_mode } = active_target;
  if (!trip_id || !owner_id) return;

  // Sort chronologically so out-of-order OS batches evaluate distance/speed accurately.
  const ordered = [...locations].sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
  let skipped_delta = 0;
  let last_accuracy: number | null = null;
  let latest_motion_state: PredictedMotionState = active_filter_state.last_accepted
    ? 'stationary'
    : 'searching';
  let state_changed = false;

  for (const location of ordered) {
    const raw = toRawFix(location);
    if (raw.accuracy !== null && Number.isFinite(raw.accuracy)) {
      last_accuracy = raw.accuracy;
    }
    const prev_anchor = active_filter_state.last_accepted;
    const decision = evaluateTrackFix(active_filter_state, raw, accuracy_mode);
    active_filter_state = decision.next_state;
    state_changed = true;

    const computed_distance =
      prev_anchor && decision.point
        ? haversineMeters(
            prev_anchor.latitude,
            prev_anchor.longitude,
            decision.point.latitude,
            decision.point.longitude,
          )
        : undefined;
    const computed_dt =
      prev_anchor && decision.point ? decision.point.timestamp_ms - prev_anchor.timestamp_ms : undefined;

    latest_motion_state = predictMotionState({
      enabled: active_target.enabled,
      speed_mps: raw.speed,
      reason: decision.reason,
      has_fix: Boolean(active_filter_state.last_accepted || decision.point),
      distance_m: computed_distance,
      dt_ms: computed_dt,
    });

    if (!decision.accept || !decision.point) {
      skipped_delta += 1;
      continue;
    }

    try {
      const point = await recordTrackedLocation(trip_id, owner_id, decision.point);
      on_background_point?.(point);
    } catch {
      // Keep processing remaining fixes so a single write failure doesn't stop tracking.
    }
  }

  on_fix_stats?.(last_accuracy, skipped_delta, latest_motion_state);

  if (state_changed) {
    await savePersistedTrackingState({
      enabled: active_target.enabled,
      trip_id,
      owner_id,
      accuracy_mode,
      filter_state: active_filter_state,
    });
  }
}

// Background task must be defined at module top level for Expo TaskManager.
if (!TaskManager.isTaskDefined(background_location_task)) {
  TaskManager.defineTask<{ locations?: Location.LocationObject[] }>(
    background_location_task,
    async ({ data, error }) => {
      if (error || !data?.locations?.length) return;
      await processLocationBatch(data.locations, true);
    },
  );
}

export interface LocationTrackingContextValue {
  tracking_enabled: boolean;
  tracking_accuracy: TrackingAccuracyMode;
  tracking_error: string;
  track_points: TrackPoint[];
  last_accuracy: number | null;
  skipped_count: number;
  predicted_state: PredictedMotionState;
  toggleTracking: () => Promise<void>;
  setTrackingAccuracy: (mode: TrackingAccuracyMode) => Promise<void>;
  clearTrackedRoute: (trip_id: string) => Promise<void>;
}

const tracking_context = createContext<LocationTrackingContextValue | null>(null);

export function LocationTrackingProvider({ children }: PropsWithChildren) {
  const repo = useLocalData();
  const { profile } = useProfile();
  const owner_id = profile?.id || repo.user_id;
  const { effective_trip } = useCurrentTrip();
  const active_trip_id = effective_trip?.id ?? null;

  const [tracking_enabled, setTrackingEnabled] = useState(false);
  const [tracking_accuracy, setTrackingAccuracyState] =
    useState<TrackingAccuracyMode>(default_tracking_mode);
  const [tracking_error, setTrackingError] = useState('');
  const [track_points, setTrackPoints] = useState<TrackPoint[]>([]);
  const [last_accuracy, setLastAccuracy] = useState<number | null>(null);
  const [skipped_count, setSkippedCount] = useState(0);
  const [predicted_state, setPredictedState] = useState<PredictedMotionState>('off');
  const subscription_ref = useRef<Location.LocationSubscription | null>(null);
  const prev_trip_id_ref = useRef<string | null>(active_trip_id);

  // Keep both RAM target and persisted headless state in sync.
  useEffect(() => {
    if (prev_trip_id_ref.current !== active_trip_id) {
      prev_trip_id_ref.current = active_trip_id;
      active_filter_state = createEmptyTrackFilterState();
    }
    active_target = {
      enabled: tracking_enabled,
      trip_id: active_trip_id,
      owner_id,
      accuracy_mode: tracking_accuracy,
    };
    void savePersistedTrackingState({
      enabled: tracking_enabled,
      trip_id: active_trip_id,
      owner_id,
      accuracy_mode: tracking_accuracy,
      filter_state: active_filter_state,
    });
  }, [active_trip_id, owner_id, tracking_accuracy, tracking_enabled]);

  // Restore saved toggle, mode, and last filter anchor on startup.
  useEffect(() => {
    let active = true;
    void Promise.all([
      repo.getSetting(tracking_setting_key),
      repo.getSetting(tracking_accuracy_key),
      loadPersistedTrackingState(),
    ])
      .then(([enabled, accuracy, persisted]) => {
        if (!active) return;
        if (enabled === 'true') {
          setTrackingEnabled(true);
        }
        if (accuracy) {
          setTrackingAccuracyState(normalizeTrackingMode(accuracy));
        } else if (persisted.accuracy_mode) {
          setTrackingAccuracyState(persisted.accuracy_mode);
        }
        if (persisted.trip_id === active_trip_id && persisted.filter_state.last_accepted) {
          active_filter_state = persisted.filter_state;
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [active_trip_id, repo]);

  // Load persisted track points whenever the active trip changes.
  useEffect(() => {
    if (!active_trip_id) {
      return;
    }
    let active = true;
    void repo
      .listTrackPoints(active_trip_id)
      .then((rows) => {
        if (active) setTrackPoints(rows);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [active_trip_id, repo]);

  // Manage background TaskManager tracking (with foreground fallback) while tracking is enabled.
  useEffect(() => {
    let active = true;

    async function stopTracking() {
      on_background_point = null;
      on_fix_stats = null;
      if (subscription_ref.current) {
        subscription_ref.current.remove();
        subscription_ref.current = null;
      }
      try {
        const started = await Location.hasStartedLocationUpdatesAsync(background_location_task);
        if (started) {
          await Location.stopLocationUpdatesAsync(background_location_task);
        }
      } catch {
        // Ignore stop errors when task was never registered natively.
      }
    }

    if (!tracking_enabled || !active_trip_id || !owner_id) {
      void stopTracking();
      return () => {
        active = false;
      };
    }

    void (async () => {
      try {
        let fg = await Location.getForegroundPermissionsAsync();
        if (!fg.granted && fg.canAskAgain) {
          fg = await Location.requestForegroundPermissionsAsync();
        }
        if (!active) return;
        if (!fg.granted) {
          setTrackingError('Location permission is required for tracking.');
          setTrackingEnabled(false);
          void repo.setSetting(tracking_setting_key, 'false').catch(() => undefined);
          return;
        }

        const profile_cfg = tracking_profiles[tracking_accuracy];

        setTrackingError('');
        on_background_point = (point) => {
          void repo.addTrackPoint(point).catch(() => undefined);
          if (active) {
            setTrackPoints((prev) => [...prev, point]);
          }
        };
        on_fix_stats = (accuracy, skipped_delta, motion_state) => {
          if (!active) return;
          if (accuracy !== null) {
            setLastAccuracy(accuracy);
          }
          if (skipped_delta > 0) {
            setSkippedCount((prev) => prev + skipped_delta);
          }
          setPredictedState(motion_state);
        };

        let bg = await Location.getBackgroundPermissionsAsync().catch(() => null);
        if (bg && !bg.granted && bg.canAskAgain) {
          bg = await Location.requestBackgroundPermissionsAsync().catch(() => null);
        }
        if (!active) return;

        if (bg?.granted) {
          try {
            await Location.startLocationUpdatesAsync(background_location_task, {
              accuracy: accuracy_map[tracking_accuracy],
              timeInterval: profile_cfg.time_interval_ms,
              distanceInterval: profile_cfg.distance_interval_m,
              deferredUpdatesInterval: profile_cfg.deferred_interval_ms,
              deferredUpdatesDistance: profile_cfg.deferred_distance_m,
              pausesUpdatesAutomatically: profile_cfg.pauses_automatically,
              activityType: activity_type_map[tracking_accuracy],
              showsBackgroundLocationIndicator: true,
              foregroundService: {
                notificationTitle: 'Tracking your trip',
                notificationBody: `Smart ${profile_cfg.label.toLowerCase()} mode is recording movement.`,
              },
            });
            return;
          } catch {
            // Fall back to foreground watchPositionAsync if native background service isn't rebuilt yet.
            setTrackingError('Background service unavailable. Tracking in foreground only.');
          }
        } else {
          setTrackingError('Allow "All the time" location for background tracking. Running in foreground.');
        }

        const sub = await Location.watchPositionAsync(
          {
            accuracy: accuracy_map[tracking_accuracy],
            timeInterval: profile_cfg.time_interval_ms,
            distanceInterval: profile_cfg.distance_interval_m,
          },
          (location) => {
            if (!active) return;
            void processLocationBatch([location], false);
          },
        );
        if (!active) {
          sub.remove();
          return;
        }
        subscription_ref.current = sub;
      } catch (failure) {
        if (active) {
          setTrackingError(
            failure instanceof Error ? failure.message : 'Unable to start location tracking.',
          );
          setTrackingEnabled(false);
        }
      }
    })();

    return () => {
      active = false;
      void stopTracking();
    };
  }, [active_trip_id, owner_id, repo, tracking_accuracy, tracking_enabled]);

  const toggleTracking = useCallback(async () => {
    const next = !tracking_enabled;
    setTrackingError('');
    if (next) {
      setSkippedCount(0);
      setPredictedState('searching');
    } else {
      setPredictedState('off');
    }
    setTrackingEnabled(next);
    await repo.setSetting(tracking_setting_key, next ? 'true' : 'false').catch(() => undefined);
  }, [repo, tracking_enabled]);

  const setTrackingAccuracy = useCallback(
    async (mode: TrackingAccuracyMode) => {
      const normalized = normalizeTrackingMode(mode);
      setTrackingAccuracyState(normalized);
      await repo.setSetting(tracking_accuracy_key, normalized).catch(() => undefined);
    },
    [repo],
  );

  const clearTrackedRoute = useCallback(
    async (trip_id: string) => {
      await repo.clearTrackPoints(trip_id);
      if (trip_id === active_trip_id) {
        active_filter_state = createEmptyTrackFilterState();
        setTrackPoints([]);
        setSkippedCount(0);
        setLastAccuracy(null);
        void savePersistedTrackingState({
          enabled: tracking_enabled,
          trip_id: active_trip_id,
          owner_id,
          accuracy_mode: tracking_accuracy,
          filter_state: active_filter_state,
        });
      }
    },
    [active_trip_id, owner_id, repo, tracking_accuracy, tracking_enabled],
  );

  const visible_points = useMemo(
    () => (active_trip_id ? track_points : []),
    [active_trip_id, track_points],
  );

  const value = useMemo<LocationTrackingContextValue>(
    () => ({
      tracking_enabled,
      tracking_accuracy,
      tracking_error,
      track_points: visible_points,
      last_accuracy,
      skipped_count,
      predicted_state: tracking_enabled ? predicted_state : 'off',
      toggleTracking,
      setTrackingAccuracy,
      clearTrackedRoute,
    }),
    [
      clearTrackedRoute,
      last_accuracy,
      predicted_state,
      setTrackingAccuracy,
      skipped_count,
      toggleTracking,
      tracking_accuracy,
      tracking_enabled,
      tracking_error,
      visible_points,
    ],
  );

  return (
    <tracking_context.Provider value={value}>
      {children}
    </tracking_context.Provider>
  );
}

export function useLocationTracking(): LocationTrackingContextValue {
  const value = useContext(tracking_context);
  if (!value) {
    throw new Error('useLocationTracking must be used inside LocationTrackingProvider.');
  }
  return value;
}
