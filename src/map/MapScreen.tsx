import { MotionPressable as Pressable, MotionPanel } from '@/features/MotionPressable';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, PanResponder, Platform,  ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useQuery } from '@powersync/react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { buildRouteTimeline } from './camera-engine';
import { Avatar } from '@/components/ui/Avatar';
import { useLocalData } from '@/local/LocalDataProvider';
import { useProfile } from '@/profile/ProfileProvider';
import type { Trip } from '@/local/repository';
import { useTripCoverUris } from '@/powersync/use-trip-cover-uris';
import {
  list_trips_sql,
  mapPowerSyncTrip,
  type PowerSyncTripRow,
} from '@/powersync/trips';
import {
  list_trip_content_cards_sql,
  mapTripContentCard,
  mapTripContentFile,
  type PowerSyncTripContentCardRow,
  type PowerSyncTripContentFileRow,
} from '@/powersync/trip-content';
import {
  getLocalTripContentFileUri,
  isTripContentFileAvailableRemotely,
} from '@/powersync/trip-content-download';
import { getTripContentFileAccessUrl } from '@/powersync/trip-content-upload';
import { useCurrentTrip } from '@/trips/CurrentTripProvider';
import { TripSummaryCard } from '@/trips/TripSummaryCard';
import { buildTripSummary, type TripSummaryPoint } from '@/trips/trip-summary';
import { useLocationTracking, type TrackingAccuracyMode } from './LocationTrackingProvider';
import { mapbox_public_token } from './map.config';
import type { MapMemoryPoint } from './map.types';
import { default_route_line_style, type RouteLineStyle } from './route-line-style';
import { MemoryThumbnail } from './MemoryThumbnail';
import MapViewport from './MapViewport';
import { formatCompactTripDateTime, formatTripDateTime } from '@/trips/trip-date-time';

const list_trip_files_sql =
  'SELECT f.id, f.content_id, f.storage_key, f.upload_time, f.last_modify_time, f.meta_data, f.upload_status, f.file_type, f.mime_type FROM trip_content_files f INNER JOIN trip_content_card c ON c.id = f.content_id WHERE c.trip_id = ?';

export function MapScreen({ onProfile, onUpdates, onOpenTrip, active_trips = [], has_unread = false, replay_trip_id }: { onProfile?: () => void; onUpdates?: () => void; onOpenTrip?: (trip_id: string) => void; active_trips?: Trip[]; has_unread?: boolean; replay_trip_id?: string }) {
  const repo = useLocalData();
  const { reference_trip_id, reference_trip, effective_trip, selectReferenceTrip } = useCurrentTrip();
  const { data: all_trip_rows } = useQuery<PowerSyncTripRow>(list_trips_sql);
  const all_trips = useMemo(() => all_trip_rows.map(mapPowerSyncTrip), [all_trip_rows]);
  const inactive_trips = useMemo(() => {
    const active_ids = new Set(active_trips.map(trip => trip.id));
    return all_trips.filter(trip => !active_ids.has(trip.id));
  }, [active_trips, all_trips]);
  const [tools_open, setToolsOpen] = useState(false);
  const [viewed_trip_id, setViewedTripId] = useState<string | null>(null);
  const target_trip_id = viewed_trip_id ?? replay_trip_id ?? effective_trip?.id ?? null;
  const displayed_trip = useMemo(
    () =>
      (target_trip_id
        ? all_trips.find(trip => trip.id === target_trip_id) ??
        active_trips.find(trip => trip.id === target_trip_id) ??
        (target_trip_id === replay_trip_id
          ? {
            id: replay_trip_id,
            owner_id: '',
            name: 'Trip replay',
            start_date: null,
            end_date: null,
            created_at: '',
            updated_at: '',
            local_version: 1,
            deleted_at: null,
          }
          : null)
        : null) ?? effective_trip,
    [active_trips, all_trips, effective_trip, replay_trip_id, target_trip_id],
  );
  const cover_uris = useTripCoverUris(repo.scope, all_trips);
  const { data: memory_card_rows } = useQuery<PowerSyncTripContentCardRow>(
    list_trip_content_cards_sql,
    [displayed_trip?.id ?? ''],
  );
  const { data: memory_file_rows } = useQuery<PowerSyncTripContentFileRow>(
    list_trip_files_sql,
    [displayed_trip?.id ?? ''],
  );
  const [remote_memory_urls, setRemoteMemoryUrls] = useState<Record<string, string>>({});
  const requested_memory_file_ids = useRef<Set<string>>(new Set());
  const files_by_card_id = useMemo(() => {
    const map = new Map<string, ReturnType<typeof mapTripContentFile>>();
    for (const row of memory_file_rows) {
      const file = mapTripContentFile(row);
      if (file.content_id && !map.has(file.content_id)) {
        map.set(file.content_id, file);
      }
    }
    return map;
  }, [memory_file_rows]);
  useEffect(() => {
    const trip_id = displayed_trip?.id;
    if (!trip_id) return;
    const missing: ReturnType<typeof mapTripContentFile>[] = [];
    for (const file of files_by_card_id.values()) {
      if (getLocalTripContentFileUri(repo.scope, file)) continue;
      if (!isTripContentFileAvailableRemotely(file)) continue;
      if (requested_memory_file_ids.current.has(file.id)) continue;
      requested_memory_file_ids.current.add(file.id);
      missing.push(file);
    }
    if (missing.length === 0) return;
    const controller = new AbortController();
    void Promise.all(
      missing.map(async (file) => {
        try {
          const url = await getTripContentFileAccessUrl(
            trip_id,
            file.id,
            file.mime_type,
            controller.signal,
          );
          return [file.id, url] as const;
        } catch {
          requested_memory_file_ids.current.delete(file.id);
          return null;
        }
      }),
    ).then((results) => {
      if (controller.signal.aborted) return;
      const updates: Record<string, string> = {};
      for (const entry of results) {
        if (entry) updates[entry[0]] = entry[1];
      }
      if (Object.keys(updates).length > 0) {
        setRemoteMemoryUrls((prev) => ({ ...prev, ...updates }));
      }
    });
    return () => controller.abort();
  }, [displayed_trip?.id, files_by_card_id, repo.scope]);
  const { trip_memories, untagged_cards } = useMemo(() => {
    if (!displayed_trip) {
      return {
        trip_memories: [] as MapMemoryPoint[],
        untagged_cards: [] as {
          id: string;
          note: string | null;
          uri: string | null;
          is_video: boolean;
          cache_key: string | null;
        }[],
      };
    }
    const points: MapMemoryPoint[] = [];
    const untagged: {
      id: string;
      note: string | null;
      uri: string | null;
      is_video: boolean;
      cache_key: string | null;
    }[] = [];
    for (const row of memory_card_rows) {
      const card = mapTripContentCard(row);
      const file = files_by_card_id.get(card.id);
      const local_uri = file ? getLocalTripContentFileUri(repo.scope, file) : null;
      const uri = local_uri ?? (file ? remote_memory_urls[file.id] ?? null : null);
      const is_video = file ? file.mime_type === 'video/mp4' : false;
      const cache_key = file?.storage_key || file?.id || card.id;
      const { latitude, longitude, captured_at, created_at, note } = card.meta_data;
      if (
        typeof latitude !== 'number' ||
        typeof longitude !== 'number' ||
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude)
      ) {
        untagged.push({ id: card.id, note: note ?? null, uri, is_video, cache_key });
        continue;
      }
      points.push({
        id: card.id,
        latitude,
        longitude,
        captured_at: captured_at ?? created_at ?? null,
        note: note ?? null,
        uri,
        is_video,
        cache_key,
        is_track_point: !file && !note?.trim() && card.meta_data.source === 'track',
      });
    }
    points.sort((a, b) => (a.captured_at ?? '').localeCompare(b.captured_at ?? ''));
    return { trip_memories: points, untagged_cards: untagged };
  }, [displayed_trip, files_by_card_id, memory_card_rows, remote_memory_urls, repo.scope]);
  const { profile, avatar_uri, notice } = useProfile();
  const insets = useSafeAreaInsets();
  const [map_error, setMapError] = useState(false);
  const [ready, setReady] = useState(false);
  const [map_key, setMapKey] = useState(0);
  const [recenter_key, setRecenterKey] = useState(0);
  const [three_d_enabled, setThreeDEnabled] = useState(false);
  const [location_message, setLocationMessage] = useState('Finding your location…');
  const [demo, setDemo] = useState(Boolean(replay_trip_id));
  const [cinematic, setCinematic] = useState(true);
  const [progress, setProgress] = useState(0);
  const [play_requested, setPlaying] = useState(Boolean(replay_trip_id));
  const last_replay_param = useRef<string | undefined>(replay_trip_id);
  useEffect(() => {
    if (!replay_trip_id || replay_trip_id === last_replay_param.current) return;
    last_replay_param.current = replay_trip_id;
    const timer = setTimeout(() => {
      setViewedTripId(replay_trip_id);
      setProgress(0);
      setCinematic(true);
      setDemo(true);
      setPlaying(true);
    }, 0);
    return () => clearTimeout(timer);
  }, [replay_trip_id]);
  const playing = play_requested && progress < 1;
  const [speed, setSpeed] = useState(1);
  const [timeline_width, setTimelineWidth] = useState(1);
  const [active_list_open, setActiveListOpen] = useState(false);
  const [active_panel_visible, setActivePanelVisible] = useState(true);
  const sheet_pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dy) > 8 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
    onPanResponderRelease: (_, gesture) => {
      if (gesture.dy > 45) setActivePanelVisible(false);
      if (gesture.dy < -30) setActiveListOpen(true);
    },
  }), []);

  const [untagged_panel_visible, setUntaggedPanelVisible] = useState(true);
  const [line_tool_open, setLineToolOpen] = useState(false);
  const [tracking_panel_open, setTrackingPanelOpen] = useState(false);
  const [summary_panel_open, setSummaryPanelOpen] = useState(false);
  const trip_summary = useMemo(() => {
    const points: TripSummaryPoint[] = trip_memories.map(point => ({
      id: point.id,
      latitude: point.latitude,
      longitude: point.longitude,
      timestamp: point.captured_at ?? null,
    }));
    const media_count =
      trip_memories.filter(point => !point.is_track_point).length + untagged_cards.length;
    const track_count = trip_memories.filter(point => point.is_track_point).length;
    return buildTripSummary(points, media_count, track_count);
  }, [trip_memories, untagged_cards.length]);
  // const route_leg_icons = useMemo<RouteLegIcon[]>(
  //   () =>
  //     trip_summary.legs
  //       .filter(leg => leg.mode !== 'stationary')
  //       .map((leg, index) => ({
  //         key: `${leg.mode}-${leg.start_time}-${index}`,
  //         latitude: leg.mid_latitude,
  //         longitude: leg.mid_longitude,
  //         icon: leg.icon,
  //         color: leg.color,
  //         label: leg.label,
  //       })),
  //   [trip_summary.legs],
  // );
  const {
    tracking_enabled,
    tracking_accuracy,
    tracking_error,
    track_points,
    toggleTracking,
    setTrackingAccuracy,
    clearTrackedRoute,
  } = useLocationTracking();
  const tracked_coordinates = useMemo<[number, number][]>(
    () =>
      displayed_trip
        ? track_points
          .filter(point => point.trip_id === displayed_trip.id)
          .map(point => [point.longitude, point.latitude])
        : [],
    [displayed_trip, track_points],
  );
  const accuracy_options: { mode: TrackingAccuracyMode; label: string }[] = [
    { mode: 'balanced', label: 'Balanced' },
    { mode: 'high', label: 'High' },
    { mode: 'best', label: 'Best' },
  ];
  const [route_line_style, setRouteLineStyle] = useState<RouteLineStyle>(default_route_line_style);
  const [route_replay_key, setRouteReplayKey] = useState(0);
  const line_color_options = ['#8b80ff', '#ef6c76', '#2d9cdb', '#72b96a', '#f59e0b', '#253348'];
  // Load persisted route line config from local-only user_settings on startup.
  useEffect(() => {
    let active = true;
    void repo
      .getSetting('route_line_style')
      .then((raw) => {
        if (!active || !raw) return;
        try {
          const parsed = JSON.parse(raw) as Partial<RouteLineStyle>;
          if (parsed && typeof parsed === 'object') {
            setRouteLineStyle({ ...default_route_line_style, ...parsed });
          }
        } catch {
          // Ignore malformed saved settings and keep defaults.
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [repo]);
  const updateRouteLineStyle = useCallback(
    (updater: (prev: RouteLineStyle) => RouteLineStyle) => {
      setRouteLineStyle((prev) => {
        const next = updater(prev);
        void repo
          .setSetting('route_line_style', JSON.stringify(next))
          .catch(() => undefined);
        return next;
      });
    },
    [repo],
  );
  const replay_duration_seconds = useMemo(() => {
    if (trip_memories.length < 2) return 30;
    const coords = trip_memories.map(point => [point.longitude, point.latitude] as [number, number]);
    const dwell_mask = trip_memories.map(point => Boolean(point.uri?.trim()));
    const timeline = buildRouteTimeline(coords, dwell_mask);
    return Math.max(10, Math.round(timeline.total_duration_seconds));
  }, [trip_memories]);
  useEffect(() => {
    if (!demo || !playing) return;
    let frame_id = 0;
    let last_time = Date.now();
    let last_commit = last_time;
    const min_commit_ms = 50; // ~20 Hz React updates; Mapbox smoothly interpolates natively.
    const step = () => {
      const now = Date.now();
      const dt_since_commit = now - last_commit;
      if (dt_since_commit >= min_commit_ms) {
        const dt_seconds = (now - last_time) / 1000;
        last_time = now;
        last_commit = now;
        const delta = (dt_seconds * speed) / replay_duration_seconds;
        setProgress(value => Math.min(1, value + delta));
      }
      frame_id = requestAnimationFrame(step);
    };
    frame_id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame_id);
  }, [demo, playing, replay_duration_seconds, speed]);
  const unavailable = Platform.OS === 'web' || !mapbox_public_token;
  return <View style={styles.screen}>
    {!unavailable && <MapViewport key={map_key} onReady={() => { setReady(true); setMapError(false); }} onError={() => setMapError(true)} trip_memories={trip_memories} onMemoryPress={(memory_id) => { if (displayed_trip) router.push({ pathname: '/(main)/memory', params: { trip_id: displayed_trip.id, memory_id } }); }} route_line_style={route_line_style} route_replay_key={route_replay_key} tracked_coordinates={tracked_coordinates}
      three_d_enabled={three_d_enabled} recenter_key={recenter_key} avatar_uri={avatar_uri} name={profile?.display_name || profile?.username} onProfile={onProfile}
      onLocationStatus={setLocationMessage} demo_progress={demo ? progress : null} cinematic={demo && cinematic} />}
    <View pointerEvents="box-none" style={[styles.header, { top: insets.top + 14, right: __DEV__ ? 72 : 18 }]}>
      <Text accessibilityRole="header" style={styles.brand}>No Name<Text style={styles.brand_mark}> ✳</Text></Text>
      <View style={styles.header_actions}>
        <Pressable accessibilityRole="button" accessibilityLabel={has_unread ? 'Updates, unread notifications' : 'Updates'} onPress={onUpdates} style={({ pressed }) => [styles.header_icon_button, { opacity: pressed ? 0.72 : 1 }]}>
          <View style={styles.bell}><View style={styles.bell_base}/><View style={styles.bell_clapper}/></View>
          {has_unread && <View style={styles.notification_dot}/ >}
        </Pressable>
        <View style={styles.header_divider}/>
        <Pressable accessibilityRole="button" accessibilityLabel="Your profile" onPress={onProfile} style={({ pressed }) => [styles.profile_button, { opacity: pressed ? 0.72 : 1 }]}>
          <Avatar uri={avatar_uri} name={profile?.display_name || profile?.username} size={42} />
        </Pressable>
      </View>
    </View>
    {!demo && displayed_trip && <Pressable accessibilityRole="button" accessibilityLabel="Choose trip to view" onPress={() => { setActivePanelVisible(true); setActiveListOpen(true); }} style={[styles.viewing_chip, { top: insets.top + 78 }]}><Text numberOfLines={1} style={[styles.label, { flex: 1 }]}>Viewing: {displayed_trip.name}</Text><Text style={styles.copy}>⌄</Text></Pressable>}
    {!demo && displayed_trip && untagged_cards.length > 0 && (
      untagged_panel_visible ? (
        <View style={[styles.side_strip, { top: insets.top + 138 }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Hide memories without location"
            onPress={() => setUntaggedPanelVisible(false)}
            style={styles.side_strip_toggle}
          >
            <Text style={styles.side_strip_title}>× {untagged_cards.length}</Text>
          </Pressable>
          <ScrollView style={{ maxHeight: 220 }} contentContainerStyle={{ gap: 6, alignItems: 'center' }}>
            {untagged_cards.map(card => (
              <Pressable
                key={card.id}
                accessibilityRole="button"
                accessibilityLabel={card.note?.trim() || `Open memory without location in ${displayed_trip.name}`}
                onPress={() => onOpenTrip?.(displayed_trip.id)}
                style={styles.side_card}
              >
                <MemoryThumbnail
                  uri={card.uri}
                  is_video={card.is_video}
                  cache_key={card.cache_key}
                  size={44}
                  border_radius={10}
                />
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Show ${untagged_cards.length} memories without location`}
          onPress={() => setUntaggedPanelVisible(true)}
          style={[styles.side_strip_collapsed, { top: insets.top + 138 }]}
        >
          <Text style={styles.side_strip_title}>⌖ {untagged_cards.length}</Text>
        </Pressable>
      )
    )}
    {(!ready || map_error || unavailable) && <View style={styles.map_status}>
      {!map_error && !unavailable && <ActivityIndicator color="#8071ff" />}
      <Text style={styles.copy}>{unavailable ? 'Open the Android or iOS app to explore your map.' : map_error ? 'The map couldn’t load. Check your connection.' : 'Opening your world…'}</Text>
      {map_error && <Pressable accessibilityRole="button" onPress={() => { setReady(false); setMapError(false); setMapKey(value => value + 1); }} style={styles.secondary}><Text style={styles.label}>Retry map</Text></Pressable>}
    </View>}
    {!unavailable && <View style={[styles.map_tools, { top: insets.top + 138 }]}>
      {tools_open && !demo && <MotionPanel style={styles.tools_menu}>
      {!demo && tools_open && displayed_trip && <Pressable accessibilityRole="button" accessibilityLabel="Trip summary" accessibilityState={{ expanded: summary_panel_open }} onPress={() => { setToolsOpen(false); setSummaryPanelOpen(value => !value); setTrackingPanelOpen(false); setLineToolOpen(false); }} style={({ pressed }) => [styles.map_tool, styles.shadow, summary_panel_open && styles.map_tool_active, { opacity: pressed ? 0.72 : 1 }]}>
        <Text style={[styles.map_tool_text, summary_panel_open && styles.map_tool_text_active]}>∑</Text>
      </Pressable>}
      {!demo && tools_open && <Pressable accessibilityRole="button" accessibilityLabel="Location tracking controls" accessibilityState={{ expanded: tracking_panel_open }} onPress={() => { setToolsOpen(false); setTrackingPanelOpen(value => !value); setLineToolOpen(false); setSummaryPanelOpen(false); }} style={({ pressed }) => [styles.map_tool, styles.shadow, tracking_enabled && styles.map_tool_tracking, tracking_panel_open && styles.map_tool_active, { opacity: pressed ? 0.72 : 1 }]}>
        <Text style={[styles.map_tool_text, tracking_enabled && styles.map_tool_tracking_text]}>●</Text>
      </Pressable>}
      {!demo && tools_open && <Pressable accessibilityRole="button" accessibilityLabel="Customize route line" accessibilityState={{ expanded: line_tool_open }} onPress={() => { setToolsOpen(false); setLineToolOpen(value => !value); setTrackingPanelOpen(false); setSummaryPanelOpen(false); }} style={({ pressed }) => [styles.map_tool, styles.shadow, line_tool_open && styles.map_tool_active, { opacity: pressed ? 0.72 : 1 }]}>
        <Text style={[styles.map_tool_text, line_tool_open && styles.map_tool_text_active]}>〰</Text>
      </Pressable>}
      </MotionPanel>}
      {!demo && <Pressable accessibilityRole="button" accessibilityLabel="Map tools" accessibilityState={{ expanded: tools_open }} onPress={() => { setToolsOpen(value => !value); setSummaryPanelOpen(false); setTrackingPanelOpen(false); setLineToolOpen(false); }} style={[styles.map_tool, styles.shadow, tools_open && styles.map_tool_active]}><Text style={[styles.map_tool_text, { fontSize: 11 }]}>Tools</Text></Pressable>}
      <Pressable accessibilityRole="switch" accessibilityLabel="3D map" accessibilityState={{ checked: three_d_enabled }} accessibilityHint="Switch between flat streets and three-dimensional terrain" onPress={() => setThreeDEnabled(value => !value)} style={({ pressed }) => [styles.map_tool, styles.shadow, three_d_enabled && styles.map_tool_active, { opacity: pressed ? 0.72 : 1 }]}>
        <Text style={[styles.map_tool_text, three_d_enabled && styles.map_tool_text_active]}>3D</Text>
      </Pressable>
      {!demo && <Pressable accessibilityRole="button" accessibilityLabel="Return to my location" onPress={() => setRecenterKey(value => value + 1)} style={({ pressed }) => [styles.map_tool, styles.shadow, { opacity: pressed ? 0.72 : 1 }]}>
        <Text style={styles.location_icon}>➤</Text>
      </Pressable>}
    </View>}
    {!unavailable && !demo && summary_panel_open && displayed_trip && (
      <MotionPanel style={[styles.summary_panel, { top: insets.top + 138 }]}>
        <TripSummaryCard summary={trip_summary} />
      </MotionPanel>
    )}
    {!unavailable && !demo && tracking_panel_open && (
      <MotionPanel style={[styles.line_tool_panel, styles.shadow, { top: insets.top + 138 }]}>
        <View style={styles.row}>
          <Text style={styles.line_tool_title}>Tracking</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close tracking panel" onPress={() => setTrackingPanelOpen(false)}>
            <Text style={styles.copy}>×</Text>
          </Pressable>
        </View>
        <View style={styles.row}>
          <Text style={styles.copy}>{tracking_enabled ? `Live (${tracked_coordinates.length} pts)` : 'Off'}</Text>
          <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked: tracking_enabled }}
            onPress={() => { void toggleTracking(); }}
            style={[styles.reference_pill, tracking_enabled && styles.tracking_pill_active]}
          >
            <Text style={[styles.reference_pill_text, tracking_enabled && styles.reference_pill_text_active]}>
              {tracking_enabled ? 'Turn off' : 'Turn on'}
            </Text>
          </Pressable>
        </View>
        <Text style={styles.copy}>Accuracy</Text>
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
          {accuracy_options.map(option => (
            <Pressable
              key={option.mode}
              accessibilityRole="button"
              accessibilityState={{ selected: tracking_accuracy === option.mode }}
              onPress={() => { void setTrackingAccuracy(option.mode); }}
              style={[styles.reference_pill, tracking_accuracy === option.mode && styles.reference_pill_active]}
            >
              <Text style={[styles.reference_pill_text, tracking_accuracy === option.mode && styles.reference_pill_text_active]}>
                {option.label}
              </Text>
            </Pressable>
          ))}
        </View>
        {!!tracking_error && <Text style={[styles.copy, { color: '#dc2626' }]}>{tracking_error}</Text>}
        {displayed_trip && tracked_coordinates.length > 0 && (
          <Pressable
            accessibilityRole="button"
            onPress={() => { void clearTrackedRoute(displayed_trip.id); }}
            style={styles.reference_pill}
          >
            <Text style={styles.reference_pill_text}>Clear route</Text>
          </Pressable>
        )}
      </MotionPanel>
    )}
    {!unavailable && !demo && line_tool_open && (
      <MotionPanel style={[styles.line_tool_panel, styles.shadow, { top: insets.top + 138 }]}>
        <View style={styles.row}>
          <Text style={styles.line_tool_title}>Route line</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close route line tool" onPress={() => setLineToolOpen(false)}>
            <Text style={styles.copy}>×</Text>
          </Pressable>
        </View>
        <View style={styles.color_row}>
          {line_color_options.map(color => (
            <Pressable
              key={color}
              accessibilityRole="button"
              accessibilityLabel={`Set line color ${color}`}
              onPress={() => updateRouteLineStyle(prev => ({ ...prev, color }))}
              style={[styles.color_swatch, { backgroundColor: color }, route_line_style.color === color && styles.color_swatch_active]}
            />
          ))}
        </View>
        <View style={styles.row}>
          <Text style={styles.copy}>Width {route_line_style.width.toFixed(1)}</Text>
          <View style={styles.stepper_row}>
            <Pressable accessibilityRole="button" onPress={() => updateRouteLineStyle(prev => ({ ...prev, width: Math.max(1.5, prev.width - 1) }))} style={styles.stepper_btn}><Text style={styles.stepper_text}>−</Text></Pressable>
            <Pressable accessibilityRole="button" onPress={() => updateRouteLineStyle(prev => ({ ...prev, width: Math.min(12, prev.width + 1) }))} style={styles.stepper_btn}><Text style={styles.stepper_text}>+</Text></Pressable>
          </View>
        </View>
        <View style={styles.row}>
          <Text style={styles.copy}>Opacity {Math.round(route_line_style.opacity * 100)}%</Text>
          <View style={styles.stepper_row}>
            <Pressable accessibilityRole="button" onPress={() => updateRouteLineStyle(prev => ({ ...prev, opacity: Math.max(0.2, +(prev.opacity - 0.15).toFixed(2)) }))} style={styles.stepper_btn}><Text style={styles.stepper_text}>−</Text></Pressable>
            <Pressable accessibilityRole="button" onPress={() => updateRouteLineStyle(prev => ({ ...prev, opacity: Math.min(1, +(prev.opacity + 0.15).toFixed(2)) }))} style={styles.stepper_btn}><Text style={styles.stepper_text}>+</Text></Pressable>
          </View>
        </View>
        <View style={styles.row}>
          <Pressable
            accessibilityRole="button"
            onPress={() => updateRouteLineStyle(prev => ({ ...prev, dasharray: prev.dasharray ? undefined : [2, 2] }))}
            style={[styles.reference_pill, !!route_line_style.dasharray && styles.reference_pill_active]}
          >
            <Text style={[styles.reference_pill_text, !!route_line_style.dasharray && styles.reference_pill_text_active]}>
              {route_line_style.dasharray ? 'Dashed' : 'Solid'}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              updateRouteLineStyle(prev => ({ ...prev, animated: true }));
              setRouteReplayKey(value => value + 1);
            }}
            style={styles.reference_pill}
          >
            <Text style={styles.reference_pill_text}>Replay</Text>
          </Pressable>
        </View>
      </MotionPanel>
    )}
    {!active_panel_visible && !demo && <Pressable accessibilityRole="button" accessibilityLabel={`Show active trips, ${active_trips.length} total`} accessibilityState={{ expanded: false }} onPress={() => setActivePanelVisible(true)} style={({ pressed }) => [styles.show_trips, styles.shadow, { bottom: insets.bottom + 16, opacity: pressed ? 0.78 : 1 }]}>
      <View style={styles.active_dot}/><Text style={styles.compact_toggle_title}>Trips ({active_trips.length})</Text><Text style={styles.compact_toggle_chevron}>⌃</Text>
    </Pressable>}
    {active_panel_visible && <MotionPanel style={[styles.bottom, styles.shadow, active_list_open && styles.bottom_open, { bottom: insets.bottom + 16 }]}>

      {demo ? <>
        <View style={styles.row}><View style={{ flex: 1 }}><Text style={styles.title}>{displayed_trip && trip_memories.length >= 2 ? displayed_trip.name : 'A little adventure'}</Text><Text style={styles.copy}>{displayed_trip && trip_memories.length >= 2 ? 'Cinematic trip replay' : 'Demo route · not a recorded trip'}</Text></View>
          <Pressable accessibilityRole="switch" accessibilityLabel="Cinematic camera" accessibilityState={{ checked: cinematic }} onPress={() => setCinematic(value => !value)} style={[styles.close, cinematic && styles.map_tool_active]}><Text style={[styles.label, cinematic && styles.map_tool_text_active]}>3D</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Close replay" onPress={() => { setDemo(false); setPlaying(false); setActiveListOpen(false); setRecenterKey(value => value + 1); }} style={styles.close}><Text style={styles.label}>✕</Text></Pressable></View>
        <View style={[styles.row, { marginTop: 18, gap: 12 }]}>
          <Pressable accessibilityRole="button" accessibilityLabel={playing ? 'Pause replay' : 'Play replay'} onPress={() => { if (progress >= 1) setProgress(0); setPlaying(value => !value); }} style={styles.play}><Text style={{ fontSize: 22, color: '#253348' }}>{playing ? 'Ⅱ' : '▶'}</Text></Pressable>
          <View style={{ flex: 1 }}><View style={styles.row}><Text style={styles.copy}>{Math.round(progress * replay_duration_seconds)}s</Text><Text style={styles.copy}>{replay_duration_seconds}s</Text></View>
            <Pressable accessibilityRole="adjustable" accessibilityLabel="Replay position" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
              accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]} onAccessibilityAction={event => setProgress(value => Math.max(0, Math.min(1, value + (event.nativeEvent.actionName === 'increment' ? 0.1 : -0.1))))}
              onTouchMove={event => setProgress(Math.max(0, Math.min(1, event.nativeEvent.locationX / timeline_width)))} onLayout={event => setTimelineWidth(event.nativeEvent.layout.width)} onPress={event => setProgress(Math.max(0, Math.min(1, event.nativeEvent.locationX / timeline_width)))} style={styles.timeline_hit}>
              <View style={styles.track}><View style={[styles.fill, { width: `${progress * 100}%` }]} /><View style={[styles.thumb, { left: `${progress * 100}%` }]} /></View>
            </Pressable></View>
          <Pressable accessibilityRole="button" accessibilityLabel={`Replay speed ${speed} times`} onPress={() => setSpeed(value => (value === 0.5 ? 1 : value === 4 ? 0.5 : value * 2))} style={styles.close}><Text style={styles.label}>{speed}×</Text></Pressable>
        </View>
      </> : <>
        <View style={styles.sheet_heading}>
          <View {...sheet_pan.panHandlers} style={{ minHeight: 20, justifyContent: 'center' }}><View style={styles.sheet_handle}/></View>
          <View style={[styles.row, { justifyContent: 'space-between' }]}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: active_list_open }} accessibilityLabel={`${active_list_open ? 'Collapse' : 'Expand'} trips, ${all_trips.length} total`} onPress={() => setActiveListOpen(value => !value)} style={styles.heading_expand}>
              <Text style={styles.sheet_title}>Your trips · {all_trips.length}</Text><Text style={styles.sheet_chevron}>{active_list_open ? '⌄' : '⌃'}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Hide active trips panel" accessibilityState={{ expanded: true }} onPress={() => setActivePanelVisible(false)} style={styles.hide_panel}><Text style={styles.hide_panel_text}>Hide</Text></Pressable>
          </View>
        </View>
        {all_trips.length === 0 ? <Text style={styles.copy}>Create your first trip, then start keeping your memories.</Text> : active_list_open ?
          <ScrollView style={styles.active_list} contentContainerStyle={{ gap: 8 }}>
            {active_trips.length > 0 && (
              <Text style={[styles.copy, { fontWeight: '800' }]}>Active trips ({active_trips.length})</Text>
            )}
            {active_trips.map(trip => {
              const cover_uri = cover_uris[trip.id] ?? null;
              const is_reference = trip.id === reference_trip_id;
              const is_viewed = trip.id === displayed_trip?.id;
              return <View key={trip.id} style={[styles.trip_item, is_reference && styles.trip_item_reference]}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Open active trip ${trip.name}`} onPress={() => onOpenTrip?.(trip.id)} style={({ pressed }) => [{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9, opacity: pressed ? 0.75 : 1 }]}>
                  {cover_uri ? <Image accessibilityLabel={`${trip.name} cover`} source={{ uri: cover_uri }} cachePolicy="memory-disk" contentFit="cover" style={styles.active_cover} /> : <View style={styles.active_dot}/>}<View style={{ flex: 1 }}><Text numberOfLines={1} style={styles.trip_name}>{trip.name}</Text><Text style={styles.copy}>{formatTripDateTime(trip.start_date)}{trip.end_date ? ` → ${formatTripDateTime(trip.end_date, true)}` : ' · Ongoing'}</Text><Text style={styles.copy}>📷 {trip.memory_count ?? 0} {trip.memory_count === 1 ? 'memory' : 'memories'}</Text></View>
                </Pressable>
                <View style={{ gap: 4, alignItems: 'flex-end' }}>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Show ${trip.name} on map`} onPress={() => setViewedTripId(trip.id === viewed_trip_id ? null : trip.id)} style={[styles.reference_pill, is_viewed && styles.reference_pill_active]}>
                    <Text style={[styles.reference_pill_text, is_viewed && styles.reference_pill_text_active]}>{is_viewed ? 'On map' : 'Show'}</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel={is_reference ? `Remove ${trip.name} as reference trip` : `Set ${trip.name} as reference trip`} onPress={() => { void selectReferenceTrip(is_reference ? null : trip.id); }} style={[styles.reference_pill, is_reference && styles.reference_pill_active]}>
                    <Text style={[styles.reference_pill_text, is_reference && styles.reference_pill_text_active]}>{is_reference ? '★ Reference' : 'Set ref'}</Text>
                  </Pressable>
                </View>
              </View>;
            })}
            {inactive_trips.length > 0 && (
              <>
                <Text style={[styles.copy, { marginTop: 6, fontWeight: '800' }]}>Inactive trips ({inactive_trips.length})</Text>
                {inactive_trips.map(trip => {
                  const cover_uri = cover_uris[trip.id] ?? null;
                  const is_viewed = trip.id === displayed_trip?.id;
                  return <View key={trip.id} style={styles.trip_item}>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Open trip ${trip.name}`} onPress={() => onOpenTrip?.(trip.id)} style={({ pressed }) => [{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9, opacity: pressed ? 0.75 : 1 }]}>
                      {cover_uri ? <Image accessibilityLabel={`${trip.name} cover`} source={{ uri: cover_uri }} cachePolicy="memory-disk" contentFit="cover" style={styles.active_cover} /> : <View style={[styles.active_dot, { backgroundColor: '#a8a29e' }]}/>}<View style={{ flex: 1 }}><Text numberOfLines={1} style={styles.trip_name}>{trip.name}</Text><Text style={styles.copy}>{trip.start_date ? formatTripDateTime(trip.start_date) : 'No dates'}{trip.end_date ? ` → ${formatTripDateTime(trip.end_date, true)}` : ''}</Text></View>
                    </Pressable>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Show ${trip.name} on map`} onPress={() => setViewedTripId(trip.id === viewed_trip_id ? null : trip.id)} style={[styles.reference_pill, is_viewed && styles.reference_pill_active]}>
                      <Text style={[styles.reference_pill_text, is_viewed && styles.reference_pill_text_active]}>{is_viewed ? 'On map' : 'Show'}</Text>
                    </Pressable>
                  </View>;
                })}
              </>
            )}
          </ScrollView> : (() => {
            const featured_trip = displayed_trip ?? reference_trip ?? active_trips[0] ?? inactive_trips[0];
            const is_reference = featured_trip.id === reference_trip_id;
            const cover_uri = cover_uris[featured_trip.id] ?? null;
            return <Pressable accessibilityRole="button" accessibilityLabel={`Open active trip ${featured_trip.name}`} onPress={() => onOpenTrip?.(featured_trip.id)} style={({ pressed }) => [styles.collapsed_trip, { opacity: pressed ? 0.75 : 1 }]}>
              {cover_uri ? <Image accessibilityLabel={`${featured_trip.name} cover`} source={{ uri: cover_uri }} cachePolicy="memory-disk" contentFit="cover" style={styles.collapsed_cover} /> : <View style={styles.active_dot}/>}<View style={{ flex: 1 }}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Text numberOfLines={1} style={[styles.collapsed_trip_name, { flexShrink: 1 }]}>{featured_trip.name}</Text>{is_reference && <View style={styles.collapsed_ref_badge}><Text style={styles.collapsed_ref_text}>★ Ref</Text></View>}</View><Text numberOfLines={1} style={styles.collapsed_trip_copy}>{featured_trip.end_date ? `${formatCompactTripDateTime(featured_trip.start_date)} → ${formatCompactTripDateTime(featured_trip.end_date, true)}` : `${formatCompactTripDateTime(featured_trip.start_date)} · Ongoing`}</Text></View><Text style={styles.collapsed_trip_copy}>📷 {featured_trip.memory_count ?? 0}</Text>
            </Pressable>;
          })()}
        {active_list_open && <Pressable accessibilityRole="button" accessibilityLabel={displayed_trip && trip_memories.length >= 2 ? `Replay ${displayed_trip.name}` : 'Try sample replay'} onPress={() => { setProgress(0); setDemo(true); setPlaying(true); }} style={{ minHeight: 34, justifyContent: 'center' }}><Text style={styles.copy}>{displayed_trip && trip_memories.length >= 2 ? 'Replay trip in 3D ↗' : 'Try a sample replay ↗'}</Text></Pressable>}
        {!demo && <View style={{ gap: 10, paddingTop: 10 }}>{effective_trip && <View style={styles.row}><View style={{ flex: 1 }}><Text numberOfLines={1} style={styles.label}>{tracking_enabled ? 'Recording to: ' : 'Default trip: '}{effective_trip?.name ?? 'Choose an active trip'}</Text><Text style={styles.copy}>{tracking_enabled ? '● Route recording is on' : 'Route recording is off'}</Text></View><Pressable accessibilityRole="button" disabled={!effective_trip} onPress={() => { void toggleTracking(); }} style={[styles.reference_pill, !effective_trip && { opacity: 0.4 }]}><Text style={styles.label}>{tracking_enabled ? 'Stop' : 'Record'}</Text></Pressable></View>}<Pressable accessibilityRole="button" onPress={() => displayed_trip ? router.push({ pathname: '/(main)/memory', params: { trip_id: displayed_trip.id } }) : router.push('/(main)/create-trip')} style={styles.add_memory}><Text style={styles.label}>{displayed_trip ? '+ Add memory' : '+ Create a trip'}</Text></Pressable>{displayed_trip && effective_trip && displayed_trip.id !== effective_trip.id && <Text style={styles.copy}>New memories here go to {displayed_trip.name}. Route recording stays in {effective_trip.name}.</Text>}</View>}
        {active_list_open && !!(location_message || notice) && <Text accessibilityLiveRegion="polite" style={[styles.copy, { marginTop: 2 }]}>{location_message || notice}</Text>}
      </>}
    </MotionPanel>}
  </View>;
}
const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: '#fff6e9' },
  tools_menu: { position: 'absolute', right: 60, top: 0, gap: 10, padding: 10, borderRadius: 22, backgroundColor: '#fffdfa', boxShadow: '0px 4px 16px rgba(37,51,72,0.12)' },
  viewing_chip: { position: 'absolute', left: 18, right: 80, minHeight: 46, borderRadius: 22, paddingHorizontal: 14, backgroundColor: '#fffdfa', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  add_memory: { minHeight: 52, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffe36b' },
  header: { position: 'absolute', left: 20, right: 20, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brand: { fontFamily: 'Nunito', fontSize: 25, fontWeight: '800', letterSpacing: -1.2, color: '#17191a' },
  brand_mark: { color: '#8b80ff', fontWeight: '700', letterSpacing: 0 },
  header_actions: { minHeight: 58, paddingHorizontal: 5, borderRadius: 30, backgroundColor: '#fffdf9ed', borderWidth: 1, borderColor: '#ffffff', flexDirection: 'row', alignItems: 'center', gap: 4, boxShadow: '0px 4px 16px rgba(40,48,45,0.12)' },
  header_icon_button: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  header_divider: { width: 1, height: 30, backgroundColor: '#e7e7e1' },
  profile_button: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  bell: { width: 19, height: 22, borderWidth: 2, borderColor: '#3f4654', borderTopLeftRadius: 11, borderTopRightRadius: 11, borderBottomLeftRadius: 5, borderBottomRightRadius: 5, borderBottomWidth: 2, alignItems: 'center', justifyContent: 'flex-end' },
  bell_base: { position: 'absolute', bottom: -4, left: -4, right: -4, height: 2, borderRadius: 1, backgroundColor: '#3f4654' },
  bell_clapper: { width: 4, height: 4, borderRadius: 2, marginBottom: -6, backgroundColor: '#3f4654' },
  notification_dot: { position: 'absolute', top: 7, right: 7, width: 10, height: 10, borderRadius: 5, borderWidth: 1, borderColor: '#fffdf9', backgroundColor: '#ef6c76' },
  shadow: { boxShadow: '0px 5px 18px rgba(59,39,72,0.14)' }, title: { fontFamily: 'Nunito', fontSize: 24, fontWeight: '900', color: '#253348' },
  copy: { fontFamily: 'Nunito', fontSize: 12, color: '#596377', lineHeight: 18 }, label: { fontFamily: 'Nunito', fontSize: 15, fontWeight: '900', color: '#253348' },
  bottom: { position: 'absolute', left: 20, right: 20, padding: 14, borderRadius: 24, backgroundColor: '#fffdfa' }, row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  bottom_open: { maxHeight: '58%', paddingTop: 10 },
  sheet_heading: { minHeight: 27, justifyContent: 'center', gap: 2 },
  heading_expand: { minHeight: 30, flexDirection: 'row', alignItems: 'center', gap: 6 },
  hide_panel: { minHeight: 30, paddingHorizontal: 9, borderRadius: 15, backgroundColor: '#f3f1ea', alignItems: 'center', justifyContent: 'center' },
  hide_panel_text: { fontFamily: 'Nunito', fontSize: 11, fontWeight: '800', color: '#596377' },
  show_trips: { position: 'absolute', left: 20, minHeight: 40, paddingHorizontal: 12, borderRadius: 20, backgroundColor: '#fffdf9ed', borderWidth: 1, borderColor: '#ffffff', flexDirection: 'row', alignItems: 'center', gap: 8 },
  compact_toggle_title: { fontFamily: 'Nunito', fontSize: 13, fontWeight: '900', color: '#253348' },
  compact_toggle_chevron: { fontFamily: 'Nunito', fontSize: 15, fontWeight: '900', color: '#596377' },
  sheet_handle: { width: 34, height: 4, borderRadius: 2, backgroundColor: '#d7d1c5', alignSelf: 'center' },
  sheet_title: { fontFamily: 'Nunito', fontSize: 16, fontWeight: '900', color: '#253348', textTransform: 'none' },
  sheet_chevron: { fontFamily: 'Nunito', fontSize: 18, fontWeight: '900', color: '#596377' },
  active_list: { maxHeight: 260, flexShrink: 1 },
  trip_item: { minHeight: 76, padding: 12, borderRadius: 17, borderWidth: 1, borderColor: '#ded8ca', backgroundColor: '#f8f7f1', flexDirection: 'row', alignItems: 'center', gap: 9 },
  trip_item_reference: { borderColor: '#8b80ff', backgroundColor: '#f3f0ff' },
  reference_pill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, borderWidth: 1, borderColor: '#d7d1c5', backgroundColor: '#fffdf9' },
  reference_pill_active: { borderColor: '#8b80ff', backgroundColor: '#8b80ff' },
  reference_pill_text: { fontFamily: 'Nunito', fontSize: 11, fontWeight: '800', color: '#596377' },
  reference_pill_text_active: { color: '#fffdf9' },
  collapsed_ref_badge: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 8, backgroundColor: '#8b80ff' },
  collapsed_ref_text: { fontFamily: 'Nunito', fontSize: 10, fontWeight: '800', color: '#fffdf9' },
  side_strip: { position: 'absolute', left: 14, width: 58, padding: 6, borderRadius: 16, backgroundColor: '#fffdf9ed', borderWidth: 1, borderColor: '#ffffff', gap: 6, alignItems: 'center', boxShadow: '0px 4px 14px rgba(40,48,45,0.12)' },
  side_strip_collapsed: { position: 'absolute', left: 14, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 16, backgroundColor: '#fffdf9ed', borderWidth: 1, borderColor: '#ffffff', boxShadow: '0px 4px 14px rgba(40,48,45,0.12)' },
  side_strip_toggle: { alignSelf: 'stretch', alignItems: 'center', paddingVertical: 2 },
  side_strip_title: { fontFamily: 'Nunito', fontSize: 11, fontWeight: '900', color: '#596377' },
  side_card: { borderRadius: 11, overflow: 'hidden', borderWidth: 1.5, borderColor: '#fffdf9' },
  collapsed_trip: { minHeight: 44, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 13, borderWidth: 1, borderColor: '#ded8ca', backgroundColor: '#f8f7f1', flexDirection: 'row', alignItems: 'center', gap: 7 },
  active_dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#72b96a' },
  active_cover: { width: 48, height: 48, borderRadius: 12 },
  collapsed_cover: { width: 32, height: 32, borderRadius: 8 },
  trip_name: { fontFamily: 'Nunito', fontSize: 18, fontWeight: '900', color: '#253348' },
  collapsed_trip_name: { fontFamily: 'Nunito', fontSize: 14, fontWeight: '900', color: '#253348' },
  collapsed_trip_copy: { fontFamily: 'Nunito', fontSize: 11, lineHeight: 15, color: '#596377' },
  trip_action: { fontFamily: 'Nunito', fontSize: 13, fontWeight: '900', color: '#253348' },
  secondary: { minHeight: 48, backgroundColor: '#e7defb', borderRadius: 24, padding: 14 },
  map_tools: { position: 'absolute', right: 22, gap: 12, alignItems: 'center' },
  line_tool_panel: { position: 'absolute', right: 72, width: 204, padding: 12, borderRadius: 18, backgroundColor: '#fffdf9f5', borderWidth: 1, borderColor: '#ffffff', gap: 9 },
  summary_panel: { position: 'absolute', right: 72, left: 20, maxWidth: 320 },
  line_tool_title: { fontFamily: 'Nunito', fontSize: 13, fontWeight: '900', color: '#253348' },
  color_row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  color_swatch: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: 'transparent' },
  color_swatch_active: { borderColor: '#253348' },
  stepper_row: { flexDirection: 'row', gap: 6 },
  stepper_btn: { width: 28, height: 26, borderRadius: 9, backgroundColor: '#f3f1ea', borderWidth: 1, borderColor: '#ded8ca', alignItems: 'center', justifyContent: 'center' },
  stepper_text: { fontFamily: 'Nunito', fontSize: 14, fontWeight: '900', color: '#253348' },
  map_tool: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#fffdf9ed', borderWidth: 1, borderColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  map_tool_active: { backgroundColor: '#e9e6ff' },
  map_tool_tracking: { backgroundColor: '#dcfce7', borderColor: '#16a34a' },
  map_tool_tracking_text: { color: '#16a34a' },
  tracking_pill_active: { borderColor: '#16a34a', backgroundColor: '#16a34a' },
  map_tool_text: { fontFamily: 'Nunito', fontSize: 13, fontWeight: '800', color: '#3f4654' },
  map_tool_text_active: { color: '#7567c8' },
  location_icon: { fontFamily: 'Nunito', fontSize: 13, color: '#3f4654', transform: [{ rotate: '-45deg' }] },
  map_status: { position: 'absolute', top: '42%', left: 36, right: 36, padding: 20, borderRadius: 24, backgroundColor: '#fffdf9ed', alignItems: 'center', gap: 12 },
  play: { width: 55, height: 55, borderRadius: 28, backgroundColor: '#ffe36b', alignItems: 'center', justifyContent: 'center' },
  close: { minWidth: 48, minHeight: 48, padding: 10, borderRadius: 24, backgroundColor: '#e7defb', alignItems: 'center', justifyContent: 'center' },
  timeline_hit: { height: 44, justifyContent: 'center', paddingHorizontal: 8 }, track: { height: 7, borderRadius: 4, backgroundColor: '#e7e1fa' }, fill: { height: 7, borderRadius: 4, backgroundColor: '#8b80ff' },
  thumb: { position: 'absolute', top: -7, marginLeft: -10, width: 21, height: 21, borderRadius: 11, borderWidth: 3, borderColor: '#8b80ff', backgroundColor: '#fffdf9' },
});
