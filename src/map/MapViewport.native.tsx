import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, Pressable, StyleSheet, View } from 'react-native';
import * as Location from 'expo-location';
import Mapbox, { Camera, CircleLayer, FillExtrusionLayer, LineLayer, MapView, MarkerView, RasterDemSource, ShapeSource, Terrain } from '@rnmapbox/maps';
import { Avatar } from '@/components/ui/Avatar';
import { mapbox_public_token, terrain_source_url } from './map.config';
import { street_style } from './street-style';
import { demo_route, routePosition } from './demo-route';
import type { MapViewportProps } from './map.types';

if (mapbox_public_token) Mapbox.setAccessToken(mapbox_public_token);
export default function MapViewport({ onError, onReady, three_d_enabled = false, recenter_key, avatar_uri, name, demo_progress, onProfile, onLocationStatus }: MapViewportProps) {
  const camera = useRef<Camera>(null);
  const [coordinate, setCoordinate] = useState<[number, number] | null>(null);
  const last_coordinate = useRef<[number, number] | null>(null);
  const demo_active = demo_progress !== null && demo_progress !== undefined;
  const location_callback = useRef(onLocationStatus);
  const pitch = three_d_enabled ? 55 : 0;
  const current_pitch = useRef(pitch);
  useEffect(() => {
    current_pitch.current = pitch;
    // Change perspective without moving away from the area the user is exploring.
    camera.current?.setCamera({ pitch, animationDuration: 650 });
  }, [pitch]);
  useEffect(() => { location_callback.current = onLocationStatus; }, [onLocationStatus]);
  useEffect(() => {
    let active = true;
    let watch: Location.LocationSubscription | null = null;
    let generation = 0;
    async function startLocation() {
      const attempt = ++generation;
      watch?.remove(); watch = null;
      try {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (!active || attempt !== generation) return;
        if (!permission.granted) { location_callback.current?.('Location is off. Enable it in Settings to find yourself.'); return; }
        if (!(await Location.hasServicesEnabledAsync())) { location_callback.current?.('Turn on device location, then return to the app.'); return; }
        location_callback.current?.('Finding your location…');
        const subscription = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, distanceInterval: 5, timeInterval: 5000 }, value => {
          if (!active || attempt !== generation) return;
          const point: [number, number] = [value.coords.longitude, value.coords.latitude];
          last_coordinate.current = point;
          setCoordinate(point);
          location_callback.current?.('');
        });
        if (!active || attempt !== generation) subscription.remove(); else watch = subscription;
      } catch { if (active) location_callback.current?.('Location is unavailable. Check device settings and try again.'); }
    }
    void startLocation();
    const app_listener = AppState.addEventListener('change', state => {
      if (state === 'active') void startLocation();
      else { generation++; watch?.remove(); watch = null; }
    });
    return () => { active = false; generation++; watch?.remove(); app_listener.remove(); };
  }, []);
  const centered = useRef(false);
  useEffect(() => {
    if (coordinate && !centered.current && !demo_active) {
      camera.current?.setCamera({ centerCoordinate: coordinate, zoomLevel: 15, pitch, animationDuration: 900 });
      centered.current = true;
    }
  }, [coordinate, demo_active, pitch]);
  useEffect(() => {
    if (!recenter_key) return;
    if (last_coordinate.current) camera.current?.setCamera({ centerCoordinate: last_coordinate.current, zoomLevel: 15, pitch: current_pitch.current, heading: 0, animationDuration: 800 });
    else { location_callback.current?.('Enable location in Settings, then return to the map.'); void Linking.openSettings().catch(() => undefined); }
  }, [recenter_key]);
  useEffect(() => {
    if (!demo_active) return;
    camera.current?.setCamera({ centerCoordinate: routePosition(demo_progress!), zoomLevel: 14.5, pitch, animationDuration: 180 });
  }, [demo_active, demo_progress, pitch]);
  return <MapView style={StyleSheet.absoluteFill} styleJSON={street_style} surfaceView={false}
    scrollEnabled zoomEnabled rotateEnabled pitchEnabled={three_d_enabled} logoEnabled attributionEnabled scaleBarEnabled={false}
    attributionPosition={{ bottom: 122, left: 12 }} logoPosition={{ bottom: 122, left: 42 }}
    onMapLoadingError={onError} onDidFinishLoadingStyle={onReady}>
    <Camera ref={camera} defaultSettings={{ centerCoordinate: [0, 20], zoomLevel: 1.5, pitch }} />
    {three_d_enabled && <>
      <RasterDemSource id="terrain-dem" url={terrain_source_url} tileSize={512} maxZoomLevel={14}>
        <Terrain sourceID="terrain-dem" style={{ exaggeration: 1 }} />
      </RasterDemSource>
      <FillExtrusionLayer id="pastel-buildings-3d" sourceID="streets" sourceLayerID="building" minZoomLevel={14} maxZoomLevel={24}
        belowLayerID="road-names" style={{ fillExtrusionColor: '#ead6b7', fillExtrusionOpacity: 0.9,
          fillExtrusionHeight: ['coalesce', ['get', 'height'], 0],
          fillExtrusionBase: ['coalesce', ['get', 'min_height'], 0] }} />
    </>}
    {coordinate && !demo_active && <MarkerView coordinate={coordinate} allowOverlap anchor={{ x: 0.5, y: 0.75 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Open your profile" onPress={onProfile} style={styles.pin}>
        <View style={styles.halo}><Avatar uri={avatar_uri} name={name} size={66} /><View style={styles.dot} /></View>
      </Pressable>
    </MarkerView>}
    {demo_active && <>
      <ShapeSource id="sample-route" shape={{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: demo_route } }}>
        <LineLayer id="sample-route-border" style={{ lineColor: '#fffdf9', lineWidth: 10, lineCap: 'round', lineJoin: 'round' }} />
        <LineLayer id="sample-route-line" style={{ lineColor: '#8b80ff', lineWidth: 6, lineCap: 'round', lineJoin: 'round' }} />
      </ShapeSource>
      <ShapeSource id="sample-position" shape={{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: routePosition(demo_progress!) } }}>
        <CircleLayer id="sample-position-dot" style={{ circleRadius: 9, circleColor: '#7767ff', circleStrokeColor: '#fffdf9', circleStrokeWidth: 3 }} />
      </ShapeSource>
    </>}
  </MapView>;
}
const styles = StyleSheet.create({ pin: { width: 108, height: 108, alignItems: 'center', justifyContent: 'center' },
  halo: { width: 104, height: 104, borderRadius: 52, backgroundColor: '#9c90ff40', alignItems: 'center', justifyContent: 'center' },
  dot: { width: 17, height: 17, borderRadius: 9, backgroundColor: '#8071ff', borderWidth: 3, borderColor: '#fff', marginTop: -4 } });
