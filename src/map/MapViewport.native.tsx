import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Dimensions, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Location from 'expo-location';
import Mapbox, { Camera, CircleLayer, Images, LineLayer, LocationPuck, MapView, MarkerView, RasterDemSource, ShapeSource, SymbolLayer, Terrain, UserTrackingMode } from '@rnmapbox/maps';
import { map_style_url, mapbox_public_token, terrain_source_url } from './map.config';
import { cinematicCamera, demo_cards_geojson, demo_route_geojson, routePosition } from './demo-route';
import { buildRouteTimeline, computeCameraPose, interpolateRoute, type FocusTarget } from './camera-engine';
import { MemoryThumbnail } from './MemoryThumbnail';
import { default_route_line_style, sliceLineByProgress } from './route-line-style';
import type { MapViewportProps } from './map.types';

const demo_card_images = {
  'demo-card-1': require('../../assets/test-images/1.jpg'),
  'demo-card-2': require('../../assets/test-images/2.jpg'),
  'demo-card-3': require('../../assets/test-images/1.jpg'),
};

if (mapbox_public_token) Mapbox.setAccessToken(mapbox_public_token);
export default function MapViewport({ onError, onReady, three_d_enabled = false, recenter_key, demo_progress, cinematic = false, onLocationStatus, trip_memories = [], onMemoryPress, route_line_style, route_replay_key, tracked_coordinates = [], route_leg_icons = [] }: MapViewportProps) {
  const camera = useRef<Camera>(null);
  const [location_enabled, setLocationEnabled] = useState(false);
  const [follow_user, setFollowUser] = useState(false);
  const location_enabled_ref = useRef(false);
  const demo_active = demo_progress !== null && demo_progress !== undefined;
  const location_callback = useRef(onLocationStatus);
  const pitch = three_d_enabled ? 55 : 0;
  useEffect(() => {
    // Change perspective without moving away from the area the user is exploring.
    camera.current?.setCamera({ pitch, animationDuration: 650 });
  }, [pitch]);
  useEffect(() => { location_callback.current = onLocationStatus; }, [onLocationStatus]);
  useEffect(() => {
    let active = true;
    async function checkLocationPermission(should_request: boolean) {
      try {
        let permission = await Location.getForegroundPermissionsAsync();
        if (should_request && !permission.granted && permission.canAskAgain) {
          permission = await Location.requestForegroundPermissionsAsync();
        }
        if (!active) return;
        if (!permission.granted) {
          location_enabled_ref.current = false;
          setLocationEnabled(false);
          setFollowUser(false);
          location_callback.current?.('Location is off. Enable it in Settings to find yourself.');
          return;
        }
        if (!(await Location.hasServicesEnabledAsync())) {
          if (!active) return;
          location_enabled_ref.current = false;
          setLocationEnabled(false);
          setFollowUser(false);
          location_callback.current?.('Turn on device location, then return to the app.');
          return;
        }
        if (!active) return;
        const was_enabled = location_enabled_ref.current;
        location_enabled_ref.current = true;
        setLocationEnabled(true);
        if (!was_enabled) setFollowUser(true);
        location_callback.current?.('');
      } catch {
        if (active) location_callback.current?.('Location is unavailable. Check device settings and try again.');
      }
    }
    void checkLocationPermission(true);
    const app_listener = AppState.addEventListener('change', state => {
      if (state === 'active') void checkLocationPermission(false);
    });
    return () => { active = false; app_listener.remove(); };
  }, []);
  useEffect(() => {
    if (!recenter_key) return;
    if (location_enabled_ref.current) setFollowUser(true);
    else { location_callback.current?.('Enable location in Settings, then return to the map.'); void Linking.openSettings().catch(() => undefined); }
  }, [recenter_key]);
  const line_style = useMemo(
    () => ({ ...default_route_line_style, ...route_line_style }),
    [route_line_style],
  );
  const route_coordinates = useMemo<[number, number][]>(
    () => trip_memories.map(point => [point.longitude, point.latitude]),
    [trip_memories],
  );
  const replay_real_trip = demo_active && route_coordinates.length >= 2;
  const real_focus_targets = useMemo<FocusTarget[]>(
    () =>
      trip_memories
        .filter(point => !point.is_track_point)
        .map(point => ({
          id: point.id,
          coordinate: [point.longitude, point.latitude] as [number, number],
          focus_radius_meters: 220,
        })),
    [trip_memories],
  );
  const camera_options = useMemo(() => {
    const dwell_mask = trip_memories.map(point => Boolean(point.uri?.trim()));
    const timeline = buildRouteTimeline(route_coordinates, dwell_mask);
    return { dwell_mask, timeline };
  }, [route_coordinates, trip_memories]);
  const cinematic_pose = demo_active && cinematic
    ? replay_real_trip
      ? computeCameraPose(route_coordinates, real_focus_targets, demo_progress!, camera_options)
      : cinematicCamera(demo_progress!)
    : null;
  const active_card_id = cinematic_pose?.focus_target_id ?? null;
  useEffect(() => {
    if (!demo_active) return;
    if (cinematic) {
      const target = replay_real_trip
        ? computeCameraPose(route_coordinates, real_focus_targets, demo_progress!, camera_options)
        : cinematicCamera(demo_progress!);
      camera.current?.setCamera({
        centerCoordinate: target.centerCoordinate,
        zoomLevel: target.zoomLevel,
        pitch: target.pitch,
        heading: target.heading,
        animationDuration: 32,
        animationMode: 'linearTo',
      });
    } else {
      const center = replay_real_trip
        ? interpolateRoute(route_coordinates, demo_progress!, camera_options)
        : routePosition(demo_progress!);
      camera.current?.setCamera({ centerCoordinate: center, zoomLevel: 14.5, pitch, heading: 0, animationDuration: 32 });
    }
  }, [demo_active, demo_progress, cinematic, pitch, replay_real_trip, route_coordinates, real_focus_targets, camera_options]);
  const route_key = useMemo(
    () => trip_memories.map(point => point.id).join('|'),
    [trip_memories],
  );
  const [line_progress, setLineProgress] = useState(1);
  useEffect(() => {
    if (!line_style.animated || route_coordinates.length < 2) {
      return;
    }
    let frame_id = 0;
    const start_time = Date.now();
    const duration = Math.max(200, line_style.animation_duration_ms);
    const step = () => {
      const elapsed = Date.now() - start_time;
      const next = Math.min(1, elapsed / duration);
      setLineProgress(next);
      if (next < 1) {
        frame_id = requestAnimationFrame(step);
      }
    };
    frame_id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame_id);
  }, [line_style.animated, line_style.animation_duration_ms, route_coordinates.length, route_key, route_replay_key]);
  const trip_route_geojson = useMemo(() => {
    if (route_coordinates.length < 2) return null;
    const coordinates = line_style.animated
      ? sliceLineByProgress(route_coordinates, line_progress)
      : route_coordinates;
    return {
      type: 'Feature' as const,
      properties: {},
      geometry: {
        type: 'LineString' as const,
        coordinates,
      },
    };
  }, [line_progress, line_style.animated, route_coordinates]);
  const [slideshow_items, setSlideshowItems] = useState<typeof trip_memories | null>(null);
  const [slideshow_index, setSlideshowIndex] = useState(0);
  const slide_width = Math.min(320, Dimensions.get('window').width - 72);
  const track_dots_geojson = useMemo(() => {
    const dots = trip_memories.filter(point => point.is_track_point);
    if (dots.length === 0) return null;
    return {
      type: 'FeatureCollection' as const,
      features: dots.map(point => ({
        type: 'Feature' as const,
        id: point.id,
        properties: { id: point.id },
        geometry: {
          type: 'Point' as const,
          coordinates: [point.longitude, point.latitude],
        },
      })),
    };
  }, [trip_memories]);
  const grouped_memories = useMemo(() => {
    const groups = new Map<
      string,
      { key: string; primary: (typeof trip_memories)[number]; items: (typeof trip_memories)[number][] }
    >();
    for (const point of trip_memories) {
      // Empty track dots render as tiny CircleLayer dots instead of MarkerView cards.
      if (point.is_track_point) continue;
      const key = `${point.latitude.toFixed(5)},${point.longitude.toFixed(5)}`;
      const existing = groups.get(key);
      if (existing) {
        existing.items.push(point);
        // Show the newest memory thumbnail on top for co-located pins.
        existing.primary = point;
      } else {
        groups.set(key, { key, primary: point, items: [point] });
      }
    }
    return Array.from(groups.values());
  }, [trip_memories]);
  const tracked_route_geojson = useMemo(() => {
    if (tracked_coordinates.length < 2) return null;
    return {
      type: 'Feature' as const,
      properties: {},
      geometry: {
        type: 'LineString' as const,
        coordinates: tracked_coordinates,
      },
    };
  }, [tracked_coordinates]);
  const terrain_active = three_d_enabled || (demo_active && cinematic);
  return <MapView style={StyleSheet.absoluteFill} styleURL={map_style_url} surfaceView={true}
    scrollEnabled zoomEnabled rotateEnabled pitchEnabled={three_d_enabled} logoEnabled attributionEnabled scaleBarEnabled={false}
    attributionPosition={{ bottom: 122, left: 12 }} logoPosition={{ bottom: 122, left: 42 }}
    onMapLoadingError={onError} onDidFinishLoadingStyle={onReady}>
    <Camera
      ref={camera}
      defaultSettings={{ centerCoordinate: [0, 20], zoomLevel: 1.5, pitch }}
      followUserLocation={location_enabled && !demo_active && follow_user}
      followUserMode={UserTrackingMode.Follow}
      followZoomLevel={15}
      followPitch={pitch}
      onUserTrackingModeChange={event => {
        if (!event.nativeEvent.payload.followUserLocation) setFollowUser(false);
      }}
    />
    <RasterDemSource id="terrain-dem" url={terrain_source_url} tileSize={512} maxZoomLevel={14}>
      <Terrain sourceID="terrain-dem" style={{ exaggeration: terrain_active ? 1 : 0 }} />
    </RasterDemSource>
    {location_enabled && !demo_active && (
      <LocationPuck puckBearingEnabled puckBearing="heading" pulsing="default" visible />
    )}
    {!demo_active && tracked_route_geojson && (
      <ShapeSource id="tracked-route" shape={tracked_route_geojson}>
        <LineLayer
          id="tracked-route-border"
          style={{
            lineColor: line_style.border_color,
            lineWidth: 7,
            lineOpacity: line_style.border_opacity,
            lineCap: 'round',
            lineJoin: 'round',
          }}
        />
        <LineLayer
          id="tracked-route-line"
          style={{
            lineColor: line_style.color,
            lineWidth: 4,
            lineOpacity: line_style.opacity,
            lineCap: 'round',
            lineJoin: 'round',
          }}
        />
      </ShapeSource>
    )}
    {(!demo_active || replay_real_trip) && trip_route_geojson && (
      <ShapeSource id="trip-route" shape={trip_route_geojson}>
        <LineLayer
          id="trip-route-border"
          style={{
            lineColor: line_style.border_color,
            lineWidth: line_style.border_width,
            lineOpacity: line_style.border_opacity,
            lineCap: 'round',
            lineJoin: 'round',
          }}
        />
        <LineLayer
          key={line_style.dasharray ? 'dashed' : 'solid'}
          id={line_style.dasharray ? 'trip-route-line-dashed' : 'trip-route-line-solid'}
          style={{
            lineColor: line_style.color,
            lineWidth: line_style.width,
            lineOpacity: line_style.opacity,
            lineCap: 'round',
            lineJoin: 'round',
            ...(line_style.dasharray ? { lineDasharray: line_style.dasharray } : {}),
          }}
        />
      </ShapeSource>
    )}
    {(!demo_active || replay_real_trip) && track_dots_geojson && (
      <ShapeSource
        id="trip-track-dots"
        shape={track_dots_geojson}
        hitbox={{ width: 28, height: 28 }}
        onPress={event => {
          const feature_id = event.features?.[0]?.properties?.id;
          if (typeof feature_id === 'string' && onMemoryPress) {
            onMemoryPress(feature_id);
          }
        }}
      >
        <CircleLayer
          id="trip-track-dots-layer"
          style={{
            circleRadius: 3.5,
            circleColor: line_style.color,
            circleOpacity: 0.85,
            circleStrokeColor: '#fffdf9',
            circleStrokeWidth: 1.5,
          }}
        />
      </ShapeSource>
    )}
    {(!demo_active || replay_real_trip) && route_leg_icons.map(leg => (
      <MarkerView
        key={leg.key}
        coordinate={[leg.longitude, leg.latitude]}
        allowOverlap={true}
        allowOverlapWithPuck={true}
        allowZElevate={true}
      >
        <View accessibilityLabel={leg.label} style={[styles.leg_icon_badge, { borderColor: leg.color }]}>
          <Text style={styles.leg_icon_text}>{leg.icon}</Text>
        </View>
      </MarkerView>
    ))}
    {(!demo_active || replay_real_trip) && grouped_memories.map(group => (
      <MarkerView
        key={group.key}
        coordinate={[group.primary.longitude, group.primary.latitude]}
        allowOverlap={true}
        allowOverlapWithPuck={true}
        allowZElevate={true}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            group.items.length > 1
              ? `${group.items.length} memories at this location`
              : group.primary.note?.trim() || 'Open trip memory'
          }
          onPress={() => {
            if (group.items.length > 1) {
              setSlideshowIndex(0);
              setSlideshowItems(group.items);
            } else {
              onMemoryPress?.(group.primary.id);
            }
          }}
          style={styles.memory_marker_wrap}
        >
          <View style={styles.memory_marker}>
            <MemoryThumbnail
              uri={group.primary.uri}
              is_video={group.primary.is_video}
              cache_key={group.primary.cache_key}
              size={
                demo_active && cinematic
                  ? active_card_id && group.items.some(item => item.id === active_card_id)
                    ? 84
                    : 64
                  : 46
              }
              border_radius={demo_active && cinematic ? 14 : 11}
            />
          </View>
          {group.items.length > 1 && (
            <View style={styles.count_badge}>
              <Text style={styles.count_badge_text}>{group.items.length}</Text>
            </View>
          )}
        </Pressable>
      </MarkerView>
    ))}
    <Modal
      visible={!!slideshow_items}
      transparent
      animationType="fade"
      onRequestClose={() => setSlideshowItems(null)}
    >
      <Pressable style={styles.slideshow_backdrop} onPress={() => setSlideshowItems(null)}>
        <Pressable style={[styles.slideshow_card, { width: slide_width + 24 }]} onPress={() => {}}>
          <View style={styles.slideshow_header}>
            <Text style={styles.slideshow_title}>
              {slideshow_items ? `${slideshow_index + 1} / ${slideshow_items.length}` : ''}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close slideshow"
              onPress={() => setSlideshowItems(null)}
            >
              <Text style={styles.slideshow_close}>×</Text>
            </Pressable>
          </View>
          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={event => {
              const next_index = Math.round(event.nativeEvent.contentOffset.x / slide_width);
              setSlideshowIndex(next_index);
            }}
          >
            {slideshow_items?.map(item => (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={item.note?.trim() || 'Open memory'}
                onPress={() => {
                  setSlideshowItems(null);
                  onMemoryPress?.(item.id);
                }}
                style={{ width: slide_width, gap: 8 }}
              >
                <MemoryThumbnail
                  uri={item.uri}
                  is_video={item.is_video}
                  cache_key={item.cache_key}
                  size={slide_width}
                  border_radius={16}
                />
                {!!item.note && (
                  <Text numberOfLines={2} style={styles.slideshow_note}>
                    {item.note}
                  </Text>
                )}
              </Pressable>
            ))}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
    {demo_active && replay_real_trip && (
      <ShapeSource
        id="trip-replay-position"
        shape={{
          type: 'Feature',
          properties: {},
          geometry: { type: 'Point', coordinates: interpolateRoute(route_coordinates, demo_progress!, camera_options) },
        }}
      >
        <CircleLayer id="trip-replay-position-dot" style={{ circleRadius: 9, circleColor: line_style.color, circleStrokeColor: '#fffdf9', circleStrokeWidth: 3 }} />
      </ShapeSource>
    )}
    {demo_active && !replay_real_trip && <>
      <Images images={demo_card_images} />
      <ShapeSource id="sample-route" shape={demo_route_geojson}>
        <LineLayer id="sample-route-border" style={{ lineColor: '#fffdf9', lineWidth: 10, lineCap: 'round', lineJoin: 'round' }} />
        <LineLayer id="sample-route-line" style={{ lineColor: '#8b80ff', lineWidth: 6, lineCap: 'round', lineJoin: 'round' }} />
      </ShapeSource>
      {cinematic && <ShapeSource id="demo-cards" shape={demo_cards_geojson}>
        <SymbolLayer id="demo-cards-layer"
          filter={['==', ['get', 'id'], active_card_id ?? '']}
          style={{
            iconImage: ['get', 'image_key'],
            iconAllowOverlap: true,
            iconIgnorePlacement: true,
            iconPitchAlignment: 'viewport',
            iconAnchor: 'bottom',
            iconOffset: [10, 80],
            iconSize: ['interpolate', ['linear'], ['zoom'], 15, 0.18, 16.5, 0.28, 18, 0.42],
          }} />
      </ShapeSource>}
      <ShapeSource id="sample-position" shape={{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: routePosition(demo_progress!) } }}>
        <CircleLayer id="sample-position-dot" style={{ circleRadius: 9, circleColor: '#7767ff', circleStrokeColor: '#fffdf9', circleStrokeWidth: 3 }} />
      </ShapeSource>
    </>}
  </MapView>;
}

const styles = StyleSheet.create({
  memory_marker_wrap: {
    paddingTop: 6,
    paddingRight: 6,
  },
  memory_marker: {
    borderRadius: 14,
    borderWidth: 2.5,
    borderColor: '#fffdf9',
    backgroundColor: '#dfd2ff',
    overflow: 'hidden',
    elevation: 4,
  },
  count_badge: {
    position: 'absolute',
    top: 0,
    right: 0,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    backgroundColor: '#8b80ff',
    borderWidth: 2,
    borderColor: '#fffdf9',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
  },
  count_badge_text: {
    fontFamily: 'Nunito',
    fontSize: 10,
    fontWeight: '900',
    color: '#fffdf9',
  },
  leg_icon_badge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#fffdf9',
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 5,
  },
  leg_icon_text: {
    fontSize: 12,
  },
  slideshow_backdrop: {
    flex: 1,
    backgroundColor: 'rgba(33, 22, 68, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  slideshow_card: {
    padding: 12,
    borderRadius: 22,
    backgroundColor: '#fffdf9',
    gap: 10,
  },
  slideshow_header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  slideshow_title: {
    fontFamily: 'Nunito',
    fontSize: 14,
    fontWeight: '900',
    color: '#211644',
  },
  slideshow_close: {
    fontFamily: 'Nunito',
    fontSize: 22,
    fontWeight: '800',
    color: '#75658d',
    paddingHorizontal: 6,
  },
  slideshow_note: {
    fontFamily: 'Nunito',
    fontSize: 13,
    fontWeight: '700',
    color: '#211644',
    paddingHorizontal: 4,
  },
});
