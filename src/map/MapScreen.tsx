import { useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GlobeBackdrop } from '@/components/GlobeBackdrop';
import { CenteredDialog } from '@/components/ui/CenteredDialog';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { LocationAccessDialog } from './LocationAccessDialog';
import { useForegroundLocation } from './useForegroundLocation';
import { mapbox_public_token } from './map.config';
import MapViewport from './MapViewport';

export function MapScreen() {
  if (Platform.OS === 'web' || !mapbox_public_token) return <View style={styles.screen}><View style={styles.backdrop}><GlobeBackdrop expanded /></View>
    <CenteredDialog><Text style={styles.title}>Your world is almost ready.</Text>
      <Text style={styles.copy}>{Platform.OS === 'web' ? 'Open no name on the iOS or Android development app to use the map.' : 'The map is not configured yet. Please try again after setup is complete.'}</Text>
    </CenteredDialog></View>;
  return <ConfiguredMap />;
}
function ConfiguredMap() {
  const location = useForegroundLocation();
  const [map_error, setMapError] = useState(false);
  const [map_key, setMapKey] = useState(0);
  return <View style={styles.screen}>
    <MapViewport key={map_key} position={location.phase === 'ready' ? location.position : null} onError={() => setMapError(true)} onReady={() => setMapError(false)} />
    <SafeAreaView pointerEvents="none" style={styles.header}><Text style={styles.brand}>no name ✳</Text></SafeAreaView>
    <LocationAccessDialog phase={location.phase} onRequest={location.requestAccess} onRetry={location.retry} />
    {map_error && <CenteredDialog><Text style={styles.title}>The map couldn’t load.</Text><Text style={styles.copy}>Check your connection and try again.</Text>
      <PrimaryButton label="Retry map" onPress={() => { setMapError(false); setMapKey(value => value + 1); }} /></CenteredDialog>}
  </View>;
}
const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: '#c9edff' }, backdrop: { flex: 1, justifyContent: 'center' }, header: { position: 'absolute', top: 0, left: 22 },
  brand: { fontFamily: 'Nunito', fontSize: 32, fontWeight: '900', color: '#202b53', backgroundColor: '#c9edffdd', borderRadius: 16, paddingHorizontal: 10 },
  title: { fontFamily: 'Nunito', fontSize: 25, fontWeight: '900', color: '#202b53', textAlign: 'center' }, copy: { fontFamily: 'Nunito', fontSize: 14, color: '#626b86', textAlign: 'center' } });
