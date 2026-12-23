import { Image, Pressable, Text, View } from 'react-native';
import { Camera, MapView, MarkerView } from '@rnmapbox/maps';
import { map_style_url, mapbox_public_token } from '@/map/map.config';
import { TripPreview } from '@/features/ui';
import { isVideoFile, mediaUri } from '@/local/media';
import type { Memory } from '@/local/repository';
export default function TripMap({ memories, scope, onMemory }: {
    memories: Memory[];
    scope: string;
    onMemory: (id: string) => void;
}) {
    const points = memories.filter(memory => memory.latitude !== null && memory.longitude !== null);
    if (!points.length || !mapbox_public_token)
        return <TripPreview />;
    return <View style={{ height: 230, borderRadius: 24, overflow: 'hidden' }}><MapView style={{ flex: 1 }} styleURL={map_style_url} surfaceView={false} logoEnabled attributionEnabled>
    <Camera defaultSettings={{ centerCoordinate: [points[0].longitude!, points[0].latitude!], zoomLevel: 13, pitch: 0 }}/>
    {points.map(memory => {
      const local_uri = memory.file_name ? mediaUri(scope, memory.file_name) : null;
      return <MarkerView key={memory.id} coordinate={[memory.longitude!, memory.latitude!]}><Pressable accessibilityRole="button" accessibilityLabel="Open memory at this location" onPress={() => onMemory(memory.id)} style={{ width: 52, height: 52, borderRadius: 15, borderWidth: 3, borderColor: 'white', backgroundColor: '#dfd2ff', overflow: 'hidden', justifyContent: 'center', alignItems: 'center' }}>{memory.file_name && isVideoFile(memory.file_name) ? <Text style={{ color: '#30364a', fontSize: 22 }}>▶</Text> : local_uri ? <Image source={{ uri: local_uri }} style={{ width: '100%', height: '100%' }}/> : <Text style={{ color: '#30364a', fontSize: 22 }}>⌖</Text>}</Pressable></MarkerView>;
    })}
  </MapView></View>;
}
