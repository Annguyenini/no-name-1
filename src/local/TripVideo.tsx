import { useVideoPlayer, VideoView } from 'expo-video';
import type { StyleProp, ViewStyle } from 'react-native';

export default function TripVideo({ uri, style }: { uri: string; style: StyleProp<ViewStyle> }) {
    const player = useVideoPlayer(uri);
    return <VideoView player={player} style={style} nativeControls contentFit="contain" />;
}
