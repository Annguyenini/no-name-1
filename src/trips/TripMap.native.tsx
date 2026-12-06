import { Image, Pressable, View } from 'react-native';
import { Camera, MapView, MarkerView } from '@rnmapbox/maps';
import { street_style } from '@/map/street-style';
import { mapbox_public_token } from '@/map/map.config';
import { TripPreview } from '@/features/ui';
import { mediaUri } from '@/local/media';
import type { Memory } from '@/local/repository';
export default function TripMap({ memories, scope, onMemory }: {
    memories: Memory[];
    scope: string;
    onMemory: (id: string) => void;
}) {
    const points = memories.filter(memory => memory.latitude !== null && memory.longitude !== null);
    if (!points.length || !mapbox_public_token)
        return <TripPreview />;
    return <View style={{ height: 230, borderRadius: 24, overflow: 'hidden' }}><MapView style={{ flex: 1 }} styleJSON={street_style} surfaceView={false} logoEnabled attributionEnabled>
    <Camera defaultSettings={{ centerCoordinate: [points[0].longitude!, points[0].latitude!], zoomLevel: 13, pitch: 0 }}/>
    {points.map(memory => <MarkerView key={memory.id} coordinate={[memory.longitude!, memory.latitude!]}><Pressable accessibilityRole="button" accessibilityLabel="Open memory at this location" onPress={() => onMemory(memory.id)} style={{ width: 52, height: 52, borderRadius: 15, borderWidth: 3, borderColor: 'white', backgroundColor: '#dfd2ff', overflow: 'hidden' }}><Image source={{ uri: mediaUri(scope, memory.file_name) ?? undefined }} style={{ width: '100%', height: '100%' }}/></Pressable></MarkerView>)}
  </MapView></View>;
}
