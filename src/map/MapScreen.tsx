import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/ui/Avatar';
import { useLocalData } from '@/local/LocalDataProvider';
import { useProfile } from '@/profile/ProfileProvider';
import type { Trip } from '@/local/repository';
import { getLocalTripCoverUri } from '@/powersync/trip-cover-upload';
import { mapbox_public_token } from './map.config';
import MapViewport from './MapViewport';
import { formatCompactTripDateTime, formatTripDateTime } from '@/trips/trip-date-time';

export function MapScreen({ onProfile, onUpdates, onOpenTrip, active_trips = [], has_unread = false }: { onProfile?: () => void; onUpdates?: () => void; onOpenTrip?: (trip_id: string) => void; active_trips?: Trip[]; has_unread?: boolean }) {
  const repo = useLocalData();
  const { profile, avatar_uri, notice } = useProfile();
  const insets = useSafeAreaInsets();
  const [map_error, setMapError] = useState(false);
  const [ready, setReady] = useState(false);
  const [map_key, setMapKey] = useState(0);
  const [recenter_key, setRecenterKey] = useState(0);
  const [three_d_enabled, setThreeDEnabled] = useState(false);
  const [location_message, setLocationMessage] = useState('Finding your location…');
  const [demo, setDemo] = useState(false);
  const [cinematic, setCinematic] = useState(true);
  const [progress, setProgress] = useState(0);
  const [play_requested, setPlaying] = useState(false);
  const playing = play_requested && progress < 1;
  const [speed, setSpeed] = useState(1);
  const [timeline_width, setTimelineWidth] = useState(1);
  const [active_list_open, setActiveListOpen] = useState(false);
  const [active_panel_visible, setActivePanelVisible] = useState(true);
  useEffect(() => {
    if (!demo || !playing) return;
    const timer = setInterval(() => setProgress(value => Math.min(1, value + speed / 150)), 200);
    return () => clearInterval(timer);
  }, [demo, playing, speed]);
  const unavailable = Platform.OS === 'web' || !mapbox_public_token;
  return <View style={styles.screen}>
    {!unavailable && <MapViewport key={map_key} onReady={() => { setReady(true); setMapError(false); }} onError={() => setMapError(true)}
      three_d_enabled={three_d_enabled} recenter_key={recenter_key} avatar_uri={avatar_uri} name={profile?.display_name || profile?.username} onProfile={onProfile}
      onLocationStatus={setLocationMessage} demo_progress={demo ? progress : null} cinematic={demo && cinematic} />}
    <View pointerEvents="box-none" style={[styles.header, { top: insets.top + 14, right: __DEV__ ? 82 : 20 }]}>
      <Text accessibilityRole="header" style={styles.brand}>No Name<Text style={styles.brand_mark}> ✳</Text></Text>
      <View style={styles.header_actions}>
        <Pressable accessibilityRole="button" accessibilityLabel={has_unread ? 'Updates, unread notifications' : 'Updates'} onPress={onUpdates} style={({ pressed }) => [styles.header_icon_button, { opacity: pressed ? 0.72 : 1 }]}>
          <View style={styles.bell}><View style={styles.bell_base}/><View style={styles.bell_clapper}/></View>
          {has_unread && <View style={styles.notification_dot}/ >}
        </Pressable>
        <View style={styles.header_divider}/>
        <Pressable accessibilityRole="button" accessibilityLabel="Your profile" onPress={onProfile} style={({ pressed }) => [styles.profile_button, { opacity: pressed ? 0.72 : 1 }]}>
          <Avatar uri={avatar_uri} name={profile?.display_name || profile?.username} size={42} />
        </Pressable>
      </View>
    </View>
    {(!ready || map_error || unavailable) && <View style={styles.map_status}>
      {!map_error && !unavailable && <ActivityIndicator color="#8071ff" />}
      <Text style={styles.copy}>{unavailable ? 'Open the Android or iOS app to explore your map.' : map_error ? 'The map couldn’t load. Check your connection.' : 'Opening your world…'}</Text>
      {map_error && <Pressable accessibilityRole="button" onPress={() => { setReady(false); setMapError(false); setMapKey(value => value + 1); }} style={styles.secondary}><Text style={styles.label}>Retry map</Text></Pressable>}
    </View>}
    {!unavailable && !active_list_open && <View style={[styles.map_tools, { bottom: insets.bottom + 170 }]}>
      <Pressable accessibilityRole="switch" accessibilityLabel="3D map" accessibilityState={{ checked: three_d_enabled }} accessibilityHint="Switch between flat streets and three-dimensional terrain" onPress={() => setThreeDEnabled(value => !value)} style={({ pressed }) => [styles.map_tool, styles.shadow, three_d_enabled && styles.map_tool_active, { opacity: pressed ? 0.72 : 1 }]}>
        <Text style={[styles.map_tool_text, three_d_enabled && styles.map_tool_text_active]}>3D</Text>
      </Pressable>
      {!demo && <Pressable accessibilityRole="button" accessibilityLabel="Return to my location" onPress={() => setRecenterKey(value => value + 1)} style={({ pressed }) => [styles.map_tool, styles.shadow, { opacity: pressed ? 0.72 : 1 }]}>
        <Text style={styles.location_icon}>➤</Text>
      </Pressable>}
    </View>}
    {!active_panel_visible && !demo && <Pressable accessibilityRole="button" accessibilityLabel={`Show active trips, ${active_trips.length} total`} accessibilityState={{ expanded: false }} onPress={() => setActivePanelVisible(true)} style={({ pressed }) => [styles.show_trips, styles.shadow, { bottom: insets.bottom + 16, opacity: pressed ? 0.78 : 1 }]}>
      <View style={styles.active_dot}/><Text style={styles.compact_toggle_title}>Trips ({active_trips.length})</Text><Text style={styles.compact_toggle_chevron}>⌃</Text>
    </Pressable>}
    {active_panel_visible && <View style={[styles.bottom, styles.shadow, active_list_open && styles.bottom_open, { bottom: insets.bottom + 16 }]}>

      {demo ? <>
        <View style={styles.row}><View style={{ flex: 1 }}><Text style={styles.title}>A little adventure</Text><Text style={styles.copy}>Demo route · not a recorded trip</Text></View>
          <Pressable accessibilityRole="switch" accessibilityLabel="Cinematic camera" accessibilityState={{ checked: cinematic }} onPress={() => setCinematic(value => !value)} style={[styles.close, cinematic && styles.map_tool_active]}><Text style={[styles.label, cinematic && styles.map_tool_text_active]}>3D</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Close replay" onPress={() => { setDemo(false); setPlaying(false); setActiveListOpen(false); setRecenterKey(value => value + 1); }} style={styles.close}><Text style={styles.label}>✕</Text></Pressable></View>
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
        <View style={styles.sheet_heading}>
          <View style={styles.sheet_handle}/>
          <View style={[styles.row, { justifyContent: 'space-between' }]}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: active_list_open }} accessibilityLabel={`${active_list_open ? 'Collapse' : 'Expand'} active trips, ${active_trips.length} total`} onPress={() => setActiveListOpen(value => !value)} style={styles.heading_expand}>
              <Text style={styles.sheet_title}>Active trips ({active_trips.length})</Text><Text style={styles.sheet_chevron}>{active_list_open ? '⌄' : '⌃'}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Hide active trips panel" accessibilityState={{ expanded: true }} onPress={() => setActivePanelVisible(false)} style={styles.hide_panel}><Text style={styles.hide_panel_text}>Hide</Text></Pressable>
          </View>
        </View>
        {active_trips.length === 0 ? <Text style={styles.copy}>Trips that are underway will show here.</Text> : active_list_open ?
          <ScrollView style={styles.active_list} contentContainerStyle={{ gap: 8 }}>
            {active_trips.map(trip => {
              const cover_uri = getLocalTripCoverUri(repo.scope, trip.id);
              return <Pressable key={trip.id} accessibilityRole="button" accessibilityLabel={`Open active trip ${trip.name}`} onPress={() => onOpenTrip?.(trip.id)} style={({ pressed }) => [styles.trip_item, { opacity: pressed ? 0.75 : 1 }]}>
                {cover_uri ? <Image accessibilityLabel={`${trip.name} cover`} source={{ uri: cover_uri }} cachePolicy="memory-disk" contentFit="cover" style={styles.active_cover} /> : <View style={styles.active_dot}/>}<View style={{ flex: 1 }}><Text numberOfLines={1} style={styles.trip_name}>{trip.name}</Text><Text style={styles.copy}>{formatTripDateTime(trip.start_date)}{trip.end_date ? ` → ${formatTripDateTime(trip.end_date, true)}` : ' · Ongoing'}</Text><Text style={styles.copy}>📷 {trip.memory_count ?? 0} {trip.memory_count === 1 ? 'memory' : 'memories'}</Text></View><Text style={styles.trip_action}>Open ↗</Text>
              </Pressable>;
            })}
          </ScrollView> : (() => {
            const cover_uri = getLocalTripCoverUri(repo.scope, active_trips[0].id);
            return <Pressable accessibilityRole="button" accessibilityLabel={`Open active trip ${active_trips[0].name}`} onPress={() => onOpenTrip?.(active_trips[0].id)} style={({ pressed }) => [styles.collapsed_trip, { opacity: pressed ? 0.75 : 1 }]}>
              {cover_uri ? <Image accessibilityLabel={`${active_trips[0].name} cover`} source={{ uri: cover_uri }} cachePolicy="memory-disk" contentFit="cover" style={styles.collapsed_cover} /> : <View style={styles.active_dot}/>}<View style={{ flex: 1 }}><Text numberOfLines={1} style={styles.collapsed_trip_name}>{active_trips[0].name}</Text><Text numberOfLines={1} style={styles.collapsed_trip_copy}>{active_trips[0].end_date ? `${formatCompactTripDateTime(active_trips[0].start_date)} → ${formatCompactTripDateTime(active_trips[0].end_date, true)}` : `${formatCompactTripDateTime(active_trips[0].start_date)} · Ongoing`}</Text></View><Text style={styles.collapsed_trip_copy}>📷 {active_trips[0].memory_count ?? 0}</Text>
            </Pressable>;
          })()}
        {active_list_open && <Pressable accessibilityRole="button" accessibilityLabel="Try sample replay" onPress={() => { setProgress(0); setDemo(true); setPlaying(false); }} style={{ minHeight: 34, justifyContent: 'center' }}><Text style={styles.copy}>Try a sample replay ↗</Text></Pressable>}
        {active_list_open && !!(location_message || notice) && <Text accessibilityLiveRegion="polite" style={[styles.copy, { marginTop: 2 }]}>{location_message || notice}</Text>}
      </>}
    </View>}
  </View>;
}
const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: '#fff1db' },
  header: { position: 'absolute', left: 20, right: 20, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brand: { fontFamily: 'Nunito', fontSize: 29, fontWeight: '600', letterSpacing: -1.2, color: '#17191a' },
  brand_mark: { color: '#8b80ff', fontWeight: '700', letterSpacing: 0 },
  header_actions: { minHeight: 58, paddingHorizontal: 5, borderRadius: 30, backgroundColor: '#fffdf9ed', borderWidth: 1, borderColor: '#ffffff', flexDirection: 'row', alignItems: 'center', gap: 4, boxShadow: '0px 4px 16px rgba(40,48,45,0.12)' },
  header_icon_button: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  header_divider: { width: 1, height: 30, backgroundColor: '#e7e7e1' },
  profile_button: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  bell: { width: 19, height: 22, borderWidth: 2, borderColor: '#3f4654', borderTopLeftRadius: 11, borderTopRightRadius: 11, borderBottomLeftRadius: 5, borderBottomRightRadius: 5, borderBottomWidth: 2, alignItems: 'center', justifyContent: 'flex-end' },
  bell_base: { position: 'absolute', bottom: -4, left: -4, right: -4, height: 2, borderRadius: 1, backgroundColor: '#3f4654' },
  bell_clapper: { width: 4, height: 4, borderRadius: 2, marginBottom: -6, backgroundColor: '#3f4654' },
  notification_dot: { position: 'absolute', top: 7, right: 7, width: 10, height: 10, borderRadius: 5, borderWidth: 1, borderColor: '#fffdf9', backgroundColor: '#ef6c76' },
  shadow: { boxShadow: '0px 5px 18px rgba(59,39,72,0.14)' }, title: { fontFamily: 'Nunito', fontSize: 24, fontWeight: '900', color: '#211644' },
  copy: { fontFamily: 'Nunito', fontSize: 12, color: '#75658d', lineHeight: 18 }, label: { fontFamily: 'Nunito', fontSize: 15, fontWeight: '900', color: '#211644' },
  bottom: { position: 'absolute', left: 20, right: 20, padding: 8, borderRadius: 20, backgroundColor: '#fffdf9' }, row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  bottom_open: { maxHeight: '58%', paddingTop: 10 },
  sheet_heading: { minHeight: 27, justifyContent: 'center', gap: 2 },
  heading_expand: { minHeight: 30, flexDirection: 'row', alignItems: 'center', gap: 6 },
  hide_panel: { minHeight: 30, paddingHorizontal: 9, borderRadius: 15, backgroundColor: '#f3f1ea', alignItems: 'center', justifyContent: 'center' },
  hide_panel_text: { fontFamily: 'Nunito', fontSize: 11, fontWeight: '800', color: '#75658d' },
  show_trips: { position: 'absolute', left: 20, minHeight: 40, paddingHorizontal: 12, borderRadius: 20, backgroundColor: '#fffdf9ed', borderWidth: 1, borderColor: '#ffffff', flexDirection: 'row', alignItems: 'center', gap: 8 },
  compact_toggle_title: { fontFamily: 'Nunito', fontSize: 13, fontWeight: '900', color: '#211644' },
  compact_toggle_chevron: { fontFamily: 'Nunito', fontSize: 15, fontWeight: '900', color: '#75658d' },
  sheet_handle: { width: 34, height: 4, borderRadius: 2, backgroundColor: '#d7d1c5', alignSelf: 'center' },
  sheet_title: { fontFamily: 'Nunito', fontSize: 16, fontWeight: '900', color: '#211644', textTransform: 'lowercase' },
  sheet_chevron: { fontFamily: 'Nunito', fontSize: 18, fontWeight: '900', color: '#75658d' },
  active_list: { maxHeight: '78%' },
  trip_item: { minHeight: 76, padding: 12, borderRadius: 17, borderWidth: 1, borderColor: '#ded8ca', backgroundColor: '#f8f7f1', flexDirection: 'row', alignItems: 'center', gap: 9 },
  collapsed_trip: { minHeight: 44, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 13, borderWidth: 1, borderColor: '#ded8ca', backgroundColor: '#f8f7f1', flexDirection: 'row', alignItems: 'center', gap: 7 },
  active_dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#72b96a' },
  active_cover: { width: 48, height: 48, borderRadius: 12 },
  collapsed_cover: { width: 32, height: 32, borderRadius: 8 },
  trip_name: { fontFamily: 'Nunito', fontSize: 18, fontWeight: '900', color: '#211644' },
  collapsed_trip_name: { fontFamily: 'Nunito', fontSize: 14, fontWeight: '900', color: '#211644' },
  collapsed_trip_copy: { fontFamily: 'Nunito', fontSize: 11, lineHeight: 15, color: '#75658d' },
  trip_action: { fontFamily: 'Nunito', fontSize: 13, fontWeight: '900', color: '#211644' },
  secondary: { minHeight: 48, backgroundColor: '#dfd2ff', borderRadius: 24, padding: 14 },
  map_tools: { position: 'absolute', right: 22, gap: 12, alignItems: 'center' },
  map_tool: { width: 40, height: 40, borderRadius: 29, backgroundColor: '#fffdf9ed', borderWidth: 1, borderColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  map_tool_active: { backgroundColor: '#e9e6ff' },
  map_tool_text: { fontFamily: 'Nunito', fontSize: 13, fontWeight: '800', color: '#3f4654' },
  map_tool_text_active: { color: '#7567c8' },
  location_icon: { fontFamily: 'Nunito', fontSize: 13, color: '#3f4654', transform: [{ rotate: '-45deg' }] },
  map_status: { position: 'absolute', top: '42%', left: 36, right: 36, padding: 20, borderRadius: 24, backgroundColor: '#fffdf9ed', alignItems: 'center', gap: 12 },
  play: { width: 55, height: 55, borderRadius: 28, backgroundColor: '#ffe36b', alignItems: 'center', justifyContent: 'center' },
  close: { minWidth: 48, minHeight: 48, padding: 10, borderRadius: 24, backgroundColor: '#dfd2ff', alignItems: 'center', justifyContent: 'center' },
  timeline_hit: { height: 44, justifyContent: 'center', paddingHorizontal: 8 }, track: { height: 7, borderRadius: 4, backgroundColor: '#e7e1fa' }, fill: { height: 7, borderRadius: 4, backgroundColor: '#8b80ff' },
  thumb: { position: 'absolute', top: -7, marginLeft: -10, width: 21, height: 21, borderRadius: 11, borderWidth: 3, borderColor: '#8b80ff', backgroundColor: '#fffdf9' },
});
