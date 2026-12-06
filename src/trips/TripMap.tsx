import { View } from 'react-native';
import { TripPreview } from '@/features/ui';
import type { Memory } from '@/local/repository';
export default function TripMap(_props: {
    memories: Memory[];
    scope: string;
    onMemory: (id: string) => void;
}) { return <View><TripPreview /></View>; }
