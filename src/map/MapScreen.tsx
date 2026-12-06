import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/ui/Avatar';
import { useProfile } from '@/profile/ProfileProvider';
import { mapbox_public_token } from './map.config';
import MapViewport from './MapViewport';

export function MapScreen({ onProfile, onCreateTrip, onUpdates, has_unread = false }: { onProfile?: () => void; onCreateTrip?: () => void; onUpdates?: () => void; has_unread?: boolean }) {
  const { profile, avatar_uri, notice } = useProfile();
  const insets = useSafeAreaInsets();
  const [map_error, setMapError] = useState(false);
  const [ready, setReady] = useState(false);
  const [map_key, setMapKey] = useState(0);
  const [recenter_key, setRecenterKey] = useState(0);
  const [three_d_enabled, setThreeDEnabled] = useState(false);
  const [location_message, setLocationMessage] = useState('Finding your location…');
  const [demo, setDemo] = useState(false);
  const [progress, setProgress] = useState(0);
  const [play_requested, setPlaying] = useState(false);
  const playing = play_requested && progress < 1;
  const [speed, setSpeed] = useState(1);
  const [timeline_width, setTimelineWidth] = useState(1);
  useEffect(() => {
    if (!demo || !playing) return;
    const timer = setInterval(() => setProgress(value => Math.min(1, value + speed / 150)), 200);
    return () => clearInterval(timer);
  }, [demo, playing, speed]);
  const unavailable = Platform.OS === 'web' || !mapbox_public_token;
  return <View style={styles.screen}>
    {!unavailable && <MapViewport key={map_key} onReady={() => { setReady(true); setMapError(false); }} onError={() => setMapError(true)}
      three_d_enabled={three_d_enabled} recenter_key={recenter_key} avatar_uri={avatar_uri} name={profile?.display_name || profile?.username} onProfile={onProfile}
      onLocationStatus={setLocationMessage} demo_progress={demo ? progress : null} />}
    <View pointerEvents="box-none" style={[styles.header, { top: insets.top + 14, right: __DEV__ ? 82 : 20 }]}>
      <Text style={styles.brand}>no name<Text style={{ color: '#8b80ff' }}> ✳</Text></Text>
      <View style={{flexDirection:'row',gap:10,alignItems:'center'}}>
      <Pressable accessibilityRole="button" accessibilityLabel={has_unread?'Updates, unread notifications':'Updates'} onPress={onUpdates} style={{width:44,height:44,borderRadius:22,backgroundColor:'#dfd2ff',alignItems:'center',justifyContent:'center'}}><Text style={{fontSize:23,color:'#211644'}}>🔔</Text>{has_unread&&<View style={{position:'absolute',top:3,right:3,width:10,height:10,borderRadius:5,backgroundColor:'#f57985'}}/>}</Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Your profile" onPress={onProfile} style={({ pressed }) => [{ opacity: pressed ? 0.7 : 1 }, styles.shadow]}>
        <Avatar uri={avatar_uri} name={profile?.display_name || profile?.username} size={56} />
      </Pressable>
      </View>
    </View>
    {(!ready || map_error || unavailable) && <View style={styles.map_status}>
      {!map_error && !unavailable && <ActivityIndicator color="#8071ff" />}
      <Text style={styles.copy}>{unavailable ? 'Open the Android or iOS app to explore your map.' : map_error ? 'The map couldn’t load. Check your connection.' : 'Opening your world…'}</Text>
      {map_error && <Pressable accessibilityRole="button" onPress={() => { setReady(false); setMapError(false); setMapKey(value => value + 1); }} style={styles.secondary}><Text style={styles.label}>Retry map</Text></Pressable>}
    </View>}
    {!unavailable && <Pressable accessibilityRole="switch" accessibilityLabel="3D map" accessibilityState={{ checked: three_d_enabled }}
      accessibilityHint="Switch between flat streets and three-dimensional terrain and buildings"
      onPress={() => setThreeDEnabled(value => !value)}
      style={({ pressed }) => [styles.recenter, styles.shadow, { bottom: insets.bottom + 235, width: 64,
        backgroundColor: three_d_enabled ? '#dfd2ff' : '#fffdf9', opacity: pressed ? 0.7 : 1 }]}>
      <Text style={styles.label}>3D</Text><Text style={{ fontFamily: 'Nunito', fontSize: 10, color: '#75658d' }}>{three_d_enabled ? 'ON' : 'OFF'}</Text>
    </Pressable>}
    {!demo && <Pressable accessibilityRole="button" accessibilityLabel="Return to my location" onPress={() => setRecenterKey(value => value + 1)} style={[styles.recenter, styles.shadow, { bottom: insets.bottom + 167 }]}><Text style={{ color: '#211644', fontSize: 26 }}>➤</Text></Pressable>}
    <View style={[styles.bottom, styles.shadow, { bottom: insets.bottom + 16 }]}>
      {demo ? <>
        <View style={styles.row}><View><Text style={styles.title}>A little adventure</Text><Text style={styles.copy}>Demo route · not a recorded trip</Text></View>
          <Pressable accessibilityRole="button" accessibilityLabel="Close replay" onPress={() => { setDemo(false); setPlaying(false); setRecenterKey(value => value + 1); }} style={styles.close}><Text style={styles.label}>✕</Text></Pressable></View>
        <View style={[styles.row, { marginTop: 18, gap: 12 }]}>
          <Pressable accessibilityRole="button" accessibilityLabel={playing ? 'Pause replay' : 'Play replay'} onPress={() => { if (progress >= 1) setProgress(0); setPlaying(value => !value); }} style={styles.play}><Text style={{ fontSize: 22, color: '#211644' }}>{playing ? 'Ⅱ' : '▶'}</Text></Pressable>
          <View style={{ flex: 1 }}><View style={styles.row}><Text style={styles.copy}>{Math.round(progress * 30)}s</Text><Text style={styles.copy}>30s</Text></View>
            <Pressable accessibilityRole="adjustable" accessibilityLabel="Replay position" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
              accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]} onAccessibilityAction={event => setProgress(value => Math.max(0, Math.min(1, value + (event.nativeEvent.actionName === 'increment' ? 0.1 : -0.1))))}
              onTouchMove={event => setProgress(Math.max(0, Math.min(1, event.nativeEvent.locationX / timeline_width)))} onLayout={event => setTimelineWidth(event.nativeEvent.layout.width)} onPress={event => setProgress(Math.max(0, Math.min(1, event.nativeEvent.locationX / timeline_width)))} style={styles.timeline_hit}>
              <View style={styles.track}><View style={[styles.fill, { width: `${progress * 100}%` }]} /><View style={[styles.thumb, { left: `${progress * 100}%` }]} /></View>
            </Pressable></View>
          <Pressable accessibilityRole="button" accessibilityLabel={`Replay speed ${speed} times`} onPress={() => setSpeed(value => value === 4 ? 1 : value * 2)} style={styles.close}><Text style={styles.label}>{speed}×</Text></Pressable>
        </View>
      </> : <>
        <View style={styles.row}><View style={{ flex: 1 }}><Text style={styles.title}>Your world</Text><Text style={styles.copy}>{profile?.display_name ? `Hey, ${profile.display_name.split(' ')[0]} 👋` : 'A little closer to everywhere.'}</Text></View>
          <Pressable accessibilityRole="button" onPress={onCreateTrip} style={({ pressed }) => [styles.primary, { opacity: pressed ? 0.7 : 1 }]}><Text style={styles.label}>Create trip</Text></Pressable></View>
        <Pressable accessibilityRole="button" accessibilityLabel="Try sample replay" onPress={() => { setProgress(0); setDemo(true); setPlaying(false); }} style={{minHeight:36,justifyContent:'center'}}><Text style={styles.copy}>Try a sample replay ↗</Text></Pressable>
        {!!(location_message || notice) && <Text accessibilityLiveRegion="polite" style={[styles.copy, { marginTop: 8 }]}>{location_message || notice}</Text>}
      </>}
    </View>
  </View>;
}
const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: '#fff1db' },
  header: { position: 'absolute', left: 20, right: 20, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brand: { fontFamily: 'Nunito', fontSize: 23, fontWeight: '900', color: '#211644', backgroundColor: '#fffdf9ed', borderRadius: 19, paddingHorizontal: 12, paddingVertical: 4 },
  shadow: { boxShadow: '0px 5px 18px rgba(59,39,72,0.14)' }, title: { fontFamily: 'Nunito', fontSize: 24, fontWeight: '900', color: '#211644' },
  copy: { fontFamily: 'Nunito', fontSize: 12, color: '#75658d', lineHeight: 18 }, label: { fontFamily: 'Nunito', fontSize: 15, fontWeight: '900', color: '#211644' },
  bottom: { position: 'absolute', left: 16, right: 16, padding: 20, borderRadius: 30, backgroundColor: '#fffdf9' }, row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  primary: { minHeight: 50, paddingHorizontal: 18, borderRadius: 25, backgroundColor: '#ffe36b', justifyContent: 'center', alignItems: 'center' },
  secondary: { minHeight: 48, backgroundColor: '#dfd2ff', borderRadius: 24, padding: 14 },
  recenter: { position: 'absolute', right: 22, width: 54, height: 54, borderRadius: 27, backgroundColor: '#fffdf9', alignItems: 'center', justifyContent: 'center' },
  map_status: { position: 'absolute', top: '42%', left: 36, right: 36, padding: 20, borderRadius: 24, backgroundColor: '#fffdf9ed', alignItems: 'center', gap: 12 },
  play: { width: 55, height: 55, borderRadius: 28, backgroundColor: '#ffe36b', alignItems: 'center', justifyContent: 'center' },
  close: { minWidth: 48, minHeight: 48, padding: 10, borderRadius: 24, backgroundColor: '#dfd2ff', alignItems: 'center', justifyContent: 'center' },
  timeline_hit: { height: 44, justifyContent: 'center', paddingHorizontal: 8 }, track: { height: 7, borderRadius: 4, backgroundColor: '#e7e1fa' }, fill: { height: 7, borderRadius: 4, backgroundColor: '#8b80ff' },
  thumb: { position: 'absolute', top: -7, marginLeft: -10, width: 21, height: 21, borderRadius: 11, borderWidth: 3, borderColor: '#8b80ff', backgroundColor: '#fffdf9' },
});
