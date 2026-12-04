import { useEffect } from 'react';
import { Platform, StyleSheet } from 'react-native';
import Mapbox, {
  Camera,
  LocationPuck,
  MapView,
  RasterDemSource,
  Terrain,
  requestAndroidLocationPermissions,
} from '@rnmapbox/maps';
import { map_style_url, mapbox_public_token, terrain_source_url } from './map.config';
import type { MapViewportProps } from './map.types';

if (mapbox_public_token) Mapbox.setAccessToken(mapbox_public_token);

export default function MapViewport({ onError, onReady }: MapViewportProps) {
  useEffect(() => {
    if (Platform.OS === 'android') void requestAndroidLocationPermissions().catch(() => undefined);
  }, []);

  return <MapView style={StyleSheet.absoluteFill} styleURL={map_style_url} projection="globe"
    scrollEnabled zoomEnabled rotateEnabled pitchEnabled
    logoEnabled attributionEnabled scaleBarEnabled={false}
    onMapLoadingError={onError} onDidFinishLoadingStyle={onReady}>
    <Camera followUserLocation followZoomLevel={14} followPitch={55}
      defaultSettings={{ centerCoordinate: [0, 15], zoomLevel: 0, pitch: 0 }} />
    <LocationPuck />
    <RasterDemSource id="terrain-dem" url={terrain_source_url} tileSize={512} maxZoomLevel={14}>
      <Terrain sourceID="terrain-dem" style={{ exaggeration: 1 }} />
    </RasterDemSource>
  </MapView>;
}
