import { useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import Mapbox, { Camera, CircleLayer, MapView, RasterDemSource, ShapeSource, Terrain } from '@rnmapbox/maps';
import { map_style_url, mapbox_public_token, terrain_source_url } from './map.config';
import type { MapViewportProps } from './map.types';

if (mapbox_public_token) Mapbox.setAccessToken(mapbox_public_token);

export default function MapViewport({ position, onError, onReady }: MapViewportProps) {
  const camera = useRef<Camera>(null);
  const [loaded, setLoaded] = useState(false);
  const centered = useRef(false);
  useEffect(() => {
    if (!loaded) return;
    if (!position) {
      centered.current = false;
      camera.current?.setCamera({ centerCoordinate: [0, 15], zoomLevel: 0, pitch: 0, animationDuration: 0 });
    } else if (!centered.current) {
      centered.current = true;
      const zoom_level = position.accuracy !== null && position.accuracy > 1000 ? 10 : position.accuracy !== null && position.accuracy > 100 ? 12 : 14;
      camera.current?.setCamera({ centerCoordinate: [position.longitude, position.latitude], zoomLevel: zoom_level, pitch: 55, animationMode: 'flyTo', animationDuration: 1800 });
    }
  }, [loaded, position]);
  return <MapView style={StyleSheet.absoluteFill} styleURL={map_style_url} projection="globe"
    scrollEnabled={!!position} zoomEnabled={!!position} rotateEnabled={!!position} pitchEnabled={!!position}
    logoEnabled attributionEnabled scaleBarEnabled={false}
    onMapLoadingError={onError} onDidFinishLoadingStyle={() => { setLoaded(true); onReady(); }}>
    <Camera ref={camera} defaultSettings={{ centerCoordinate: [0, 15], zoomLevel: 0, pitch: 0 }} />
    <RasterDemSource id="terrain-dem" url={terrain_source_url} tileSize={512} maxZoomLevel={14}>
      <Terrain sourceID="terrain-dem" style={{ exaggeration: 1 }} />
    </RasterDemSource>
    {position && <ShapeSource id="current-position" shape={{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [position.longitude, position.latitude] } }}>
      <CircleLayer id="position-halo" style={{ circleRadius: 18, circleColor: '#3155ef', circleOpacity: 0.2 }} />
      <CircleLayer id="position-dot" style={{ circleRadius: 7, circleColor: '#3155ef', circleStrokeColor: '#fff', circleStrokeWidth: 3 }} />
    </ShapeSource>}
  </MapView>;
}
