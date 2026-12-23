import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, StyleSheet } from 'react-native';
import * as Location from 'expo-location';
import Mapbox, { Camera, CircleLayer, Images, LineLayer, LocationPuck, MapView, RasterDemSource, ShapeSource, SymbolLayer, Terrain, UserTrackingMode } from '@rnmapbox/maps';
import { map_style_url, mapbox_public_token, terrain_source_url } from './map.config';
import { cinematicCamera, demo_cards_geojson, demo_route_geojson, routePosition } from './demo-route';
import type { MapViewportProps } from './map.types';

const demo_card_images = {
  'demo-card-1': require('../../assets/test-images/1.jpg'),
  'demo-card-2': require('../../assets/test-images/2.jpg'),
  'demo-card-3': require('../../assets/test-images/1.jpg'),
};

if (mapbox_public_token) Mapbox.setAccessToken(mapbox_public_token);
export default function MapViewport({ onError, onReady, three_d_enabled = false, recenter_key, demo_progress, cinematic = false, onLocationStatus }: MapViewportProps) {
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
    async function checkLocationPermission() {
      try {
        const permission = await Location.requestForegroundPermissionsAsync();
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
    void checkLocationPermission();
    const app_listener = AppState.addEventListener('change', state => {
      if (state === 'active') void checkLocationPermission();
    });
    return () => { active = false; app_listener.remove(); };
  }, []);
  useEffect(() => {
    if (!recenter_key) return;
    if (location_enabled_ref.current) setFollowUser(true);
    else { location_callback.current?.('Enable location in Settings, then return to the map.'); void Linking.openSettings().catch(() => undefined); }
  }, [recenter_key]);
  const cinematic_pose = demo_active && cinematic ? cinematicCamera(demo_progress!) : null;
  const active_card_id = cinematic_pose?.focus_target_id ?? null;
  useEffect(() => {
    if (!demo_active) return;
    if (cinematic) {
      const target = cinematicCamera(demo_progress!);
      camera.current?.setCamera({
        centerCoordinate: target.centerCoordinate,
        zoomLevel: target.zoomLevel,
        pitch: target.pitch,
        heading: target.heading,
        animationDuration: 220,
        animationMode: 'linearTo',
      });
    } else {
      camera.current?.setCamera({ centerCoordinate: routePosition(demo_progress!), zoomLevel: 14.5, pitch, heading: 0, animationDuration: 180 });
    }
  }, [demo_active, demo_progress, cinematic, pitch]);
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
    {demo_active && <>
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
