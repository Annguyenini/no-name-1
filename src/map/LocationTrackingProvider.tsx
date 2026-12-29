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
import { AppState, type AppStateStatus } from 'react-native';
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
  formatAccuracyText,
  formatMotionAccuracyRange,
  getMotionStateDisplay,
  haversineMeters,
  normalizeTrackingMode,
  predictMotionState,
  tracking_profiles,
  type PredictedMotionState,
  type TrackFilterState,
  type TrackingAccuracyMode,
} from './track-filter';
import {
  endTrackingLiveActivity,
  startOrUpdateTrackingLiveActivity,
} from './tracking-live-activity';
import { updateTripTrackingWidget } from './tracking-widget';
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
  trip_name: string | null;
  owner_id: string | null;
  accuracy_mode: TrackingAccuracyMode;
} = {
  enabled: false,
  trip_id: null,
  trip_name: null,
  owner_id: null,
  accuracy_mode: default_tracking_mode,
};

let active_filter_state: TrackFilterState = createEmptyTrackFilterState();
let active_last_accuracy: number | null = null;
let active_predicted_state: PredictedMotionState = 'off';
let active_points_count = 0;

function syncLiveActivityFromState() {
  const effective_state: PredictedMotionState = active_target.enabled
    ? active_predicted_state !== 'off'
      ? active_predicted_state
      : 'searching'
    : 'off';
  const display = getMotionStateDisplay(effective_state);
  const range_text = formatMotionAccuracyRange(effective_state);
  const accuracy_text =
    range_text !== '—' ? range_text : formatAccuracyText(active_last_accuracy);
  const trip_name = active_target.trip_name || (active_target.enabled ? 'Active trip' : 'No active trip');

  updateTripTrackingWidget({
    trip_name,
    state_label: display.label,
    accuracy_text,
    points_count: active_points_count,
    accent_hex: display.accent_hex,
    tracking_enabled: active_target.enabled && Boolean(active_target.trip_id),
  });

  if (!active_target.enabled || !active_target.trip_id) {
    return;
  }
  void startOrUpdateTrackingLiveActivity({
    trip_name,
    state: effective_state,
    state_label: display.label,
    accuracy_text,
    points_count: active_points_count,
    symbol_name: display.symbol_name,
    accent_hex: display.accent_hex,
  });
}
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

  if (hydrate_if_missing && (!active_target.enabled || !active_target.trip_id || !active_target.owner_id)) {
    const persisted = await loadPersistedTrackingState();
    if (!persisted.enabled || !persisted.trip_id || !persisted.owner_id) {
      return;
    }
    active_target = {
      enabled: persisted.enabled,
      trip_id: persisted.trip_id,
      trip_name: persisted.trip_name,
      owner_id: persisted.owner_id,
      accuracy_mode: persisted.accuracy_mode,
    };
    active_filter_state = persisted.filter_state;
    active_last_accuracy = persisted.last_accuracy;
    active_predicted_state = persisted.predicted_state;
    active_points_count = persisted.points_count;
  }

  const { trip_id, owner_id, accuracy_mode } = active_target;
  if (!trip_id || !owner_id) return;

  // Sort chronologically so out-of-order OS batches evaluate distance/speed accurately.
  const ordered = [...locations].sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
  let skipped_delta = 0;
  let last_accuracy: number | null = active_last_accuracy;
  let latest_motion_state: PredictedMotionState =
    active_predicted_state !== 'off'
      ? active_predicted_state
      : active_filter_state.last_accepted
        ? 'stationary'
        : 'searching';
  let state_changed = false;

  for (const location of ordered) {
    const raw = toRawFix(location);
    if (raw.accuracy !== null && Number.isFinite(raw.accuracy)) {
      last_accuracy = raw.accuracy;
    }
    const prev_anchor = active_filter_state.last_accepted;
    const speed_hint_state =
      typeof raw.speed === 'number' && Number.isFinite(raw.speed) && raw.speed >= 0
        ? predictMotionState({
            enabled: true,
            speed_mps: raw.speed,
            has_fix: true,
          })
        : latest_motion_state;
    const decision = evaluateTrackFix(
      active_filter_state,
      raw,
      accuracy_mode,
      speed_hint_state,
    );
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

    // Never overwrite a valid motion state with a noisy/invalid/stale fix.
    const should_update_state =
      decision.accept ||
      decision.reason === 'stationary' ||
      (typeof raw.speed === 'number' && Number.isFinite(raw.speed) && raw.speed >= 0);

    if (should_update_state) {
      latest_motion_state = predictMotionState({
        enabled: active_target.enabled,
        speed_mps: raw.speed,
        reason: decision.reason,
        has_fix: Boolean(active_filter_state.last_accepted || decision.point),
        distance_m: computed_distance,
        dt_ms: computed_dt,
      });
    }

    if (!decision.accept || !decision.point) {
      skipped_delta += 1;
      continue;
    }

    try {
      const point = await recordTrackedLocation(trip_id, owner_id, decision.point);
      active_points_count += 1;
      on_background_point?.(point);
    } catch {
      // Keep processing remaining fixes so a single write failure doesn't stop tracking.
    }
  }

  active_last_accuracy = last_accuracy;
  active_predicted_state = latest_motion_state;
  on_fix_stats?.(last_accuracy, skipped_delta, latest_motion_state);

  if (state_changed) {
    syncLiveActivityFromState();
    await savePersistedTrackingState({
      enabled: active_target.enabled,
      trip_id,
      trip_name: active_target.trip_name,
      owner_id,
      accuracy_mode,
      last_accuracy: active_last_accuracy,
      predicted_state: active_predicted_state,
      points_count: active_points_count,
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
  const active_trip_name = effective_trip?.name ?? null;

  const [hydrated, setHydrated] = useState(false);
  const [tracking_enabled, setTrackingEnabled] = useState(false);
  const [tracking_accuracy, setTrackingAccuracyState] =
    useState<TrackingAccuracyMode>(default_tracking_mode);
  const [tracking_error, setTrackingError] = useState('');
  const [track_points, setTrackPoints] = useState<TrackPoint[]>([]);
  const [last_accuracy, setLastAccuracy] = useState<number | null>(null);
  const [skipped_count, setSkippedCount] = useState(0);
  const [predicted_state, setPredictedState] = useState<PredictedMotionState>('off');
  const subscription_ref = useRef<Location.LocationSubscription | null>(null);
  const prev_trip_id_ref = useRef<string | null>(null);

  // Restore saved toggle, mode, anchor, accuracy, and predicted state BEFORE any writes.
  useEffect(() => {
    let active = true;
    void Promise.all([
      repo.getSetting(tracking_setting_key),
      repo.getSetting(tracking_accuracy_key),
      loadPersistedTrackingState(),
    ])
      .then(([enabled_setting, accuracy_setting, persisted]) => {
        if (!active) return;
        const resolved_enabled = enabled_setting === 'true' || persisted.enabled;
        const resolved_mode = accuracy_setting
          ? normalizeTrackingMode(accuracy_setting)
          : persisted.accuracy_mode;

        setTrackingEnabled(resolved_enabled);
        setTrackingAccuracyState(resolved_mode);
        setLastAccuracy(persisted.last_accuracy);
        setPredictedState(
          resolved_enabled
            ? persisted.predicted_state !== 'off'
              ? persisted.predicted_state
              : 'searching'
            : 'off',
        );

        active_last_accuracy = persisted.last_accuracy;
        active_predicted_state = resolved_enabled ? persisted.predicted_state : 'off';
        active_points_count = persisted.points_count;
        if (persisted.filter_state.last_accepted) {
          active_filter_state = persisted.filter_state;
          prev_trip_id_ref.current = persisted.trip_id;
        }
        setHydrated(true);
      })
      .catch(() => {
        if (active) setHydrated(true);
      });
    return () => {
      active = false;
    };
  }, [repo]);

  // Keep both RAM target and persisted headless state in sync ONLY after hydration finishes.
  useEffect(() => {
    if (!hydrated) return;
    if (prev_trip_id_ref.current && active_trip_id && prev_trip_id_ref.current !== active_trip_id) {
      active_filter_state = createEmptyTrackFilterState();
    }
    if (active_trip_id) {
      prev_trip_id_ref.current = active_trip_id;
    }

    const next_state: PredictedMotionState = tracking_enabled
      ? predicted_state !== 'off'
        ? predicted_state
        : 'searching'
      : 'off';

    active_target = {
      enabled: tracking_enabled,
      trip_id: active_trip_id,
      trip_name: active_trip_name,
      owner_id,
      accuracy_mode: tracking_accuracy,
    };
    active_predicted_state = next_state;
    active_last_accuracy = last_accuracy;
    active_points_count = track_points.length;

    if (tracking_enabled && active_trip_id) {
      syncLiveActivityFromState();
    } else {
      syncLiveActivityFromState();
      void endTrackingLiveActivity();
    }

    void savePersistedTrackingState({
      enabled: tracking_enabled,
      trip_id: active_trip_id,
      trip_name: active_trip_name,
      owner_id,
      accuracy_mode: tracking_accuracy,
      last_accuracy,
      predicted_state: next_state,
      points_count: track_points.length,
      filter_state: active_filter_state,
    });
  }, [
    active_trip_id,
    active_trip_name,
    hydrated,
    last_accuracy,
    owner_id,
    predicted_state,
    track_points.length,
    tracking_accuracy,
    tracking_enabled,
  ]);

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

  // Sync latest headless background state and refresh one live fix whenever the app returns to foreground.
  useEffect(() => {
    if (!hydrated) return;
    const handleAppState = (next_app_state: AppStateStatus) => {
      if (next_app_state !== 'active') return;
      void (async () => {
        const persisted = await loadPersistedTrackingState();
        if (persisted.trip_id === active_trip_id) {
          active_filter_state = persisted.filter_state;
          active_last_accuracy = persisted.last_accuracy;
          active_predicted_state = persisted.predicted_state;
          setLastAccuracy(persisted.last_accuracy);
          if (tracking_enabled) {
            setPredictedState(
              persisted.predicted_state !== 'off' ? persisted.predicted_state : 'searching',
            );
          }
        }
        if (active_trip_id) {
          const rows = await repo.listTrackPoints(active_trip_id).catch(() => null);
          if (rows) setTrackPoints(rows);
        }
        if (tracking_enabled && active_trip_id && owner_id) {
          const fresh =
            (await Location.getLastKnownPositionAsync({ maxAge: 10_000 }).catch(() => null)) ??
            (await Location.getCurrentPositionAsync({
              accuracy: accuracy_map[tracking_accuracy],
            }).catch(() => null));
          if (fresh) {
            await processLocationBatch([fresh], false);
          }
        }
      })();
    };
    const sub = AppState.addEventListener('change', handleAppState);
    return () => {
      sub.remove();
    };
  }, [active_trip_id, hydrated, owner_id, repo, tracking_accuracy, tracking_enabled]);

  // Manage background TaskManager tracking (with foreground fallback) while tracking is enabled.
  useEffect(() => {
    if (!hydrated) return;
    let active = true;

    async function stopBackgroundService() {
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
      on_background_point = null;
      on_fix_stats = null;
      void stopBackgroundService();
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
          setPredictedState('off');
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
            // Restart background location updates cleanly with the latest profile options
            // (pausesUpdatesAutomatically: false prevents CoreLocation from locking after a stop).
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
            // Grab one immediate fix so the UI state icon updates right away instead of waiting for deferral.
            const immediate = await Location.getLastKnownPositionAsync({ maxAge: 10_000 }).catch(
              () => null,
            );
            if (immediate && active) {
              void processLocationBatch([immediate], false);
            }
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
          setPredictedState('off');
        }
      }
    })();

    return () => {
      active = false;
      on_background_point = null;
      on_fix_stats = null;
      // Only remove the foreground JS subscription on unmount/re-run; keep the native
      // background task alive while tracking_enabled is true so state keeps updating!
      if (subscription_ref.current) {
        subscription_ref.current.remove();
        subscription_ref.current = null;
      }
    };
  }, [active_trip_id, hydrated, owner_id, repo, tracking_accuracy, tracking_enabled]);

  const toggleTracking = useCallback(async () => {
    const next = !tracking_enabled;
    setTrackingError('');
    if (next) {
      setSkippedCount(0);
      setPredictedState('searching');
    } else {
      setPredictedState('off');
      active_target.enabled = false;
      active_predicted_state = 'off';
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
        active_last_accuracy = null;
        active_points_count = 0;
        active_predicted_state = tracking_enabled ? 'searching' : 'off';
        setTrackPoints([]);
        setSkippedCount(0);
        setLastAccuracy(null);
        setPredictedState(active_predicted_state);
        syncLiveActivityFromState();
        void savePersistedTrackingState({
          enabled: tracking_enabled,
          trip_id: active_trip_id,
          trip_name: active_trip_name,
          owner_id,
          accuracy_mode: tracking_accuracy,
          last_accuracy: null,
          predicted_state: active_predicted_state,
          points_count: 0,
          filter_state: active_filter_state,
        });
      }
    },
    [active_trip_id, active_trip_name, owner_id, repo, tracking_accuracy, tracking_enabled],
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
