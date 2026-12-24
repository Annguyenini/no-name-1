import { Tabs } from 'expo-router';
import type { ComponentRef, Ref } from 'react';
import { View, type ColorValue } from 'react-native';
import { MotionPressable } from '@/features/MotionPressable';
function TabIcon({ kind, color }: { kind: 'map' | 'camera' | 'trips'; color: ColorValue }) {
  return <View accessible={false} style={{ width: 24, height: 24, alignItems: 'center', justifyContent: 'center' }}>
    {kind === 'map' ? <View style={{ flexDirection: 'row' }}>{[0, 1, 2].map(index => <View key={index} style={{ width: 7, height: 18, borderWidth: 1.5, borderColor: color, transform: [{ skewY: index === 1 ? '18deg' : '-18deg' }] }}/>)}</View> : <View style={{ width: 22, height: 17, borderWidth: 1.8, borderColor: color, borderRadius: 4, alignItems: 'center', justifyContent: 'center' }}><View style={{ position: 'absolute', top: -5, width: 9, height: 4, borderWidth: 1.5, borderColor: color, borderBottomWidth: 0, borderTopLeftRadius: 2, borderTopRightRadius: 2 }}/>{kind === 'camera' && <View style={{ width: 8, height: 8, borderRadius: 4, borderWidth: 1.5, borderColor: color }}/>}</View>}
  </View>;
}
export default function MainTabs() {
    return <Tabs screenOptions={{ headerShown: false, tabBarButton: ({ ref: tab_ref, ...props }) => <MotionPressable {...props} ref={tab_ref as Ref<ComponentRef<typeof MotionPressable>>} style={[props.style, { borderRadius: 18, overflow: 'hidden' }]}/>, tabBarActiveTintColor: '#253348', tabBarInactiveTintColor: '#75658d', tabBarActiveBackgroundColor: '#e7defb', tabBarStyle: { backgroundColor: '#fffdf9', borderTopWidth: 0 }, tabBarItemStyle: { borderRadius: 18, marginHorizontal: 8, marginVertical: 5 }, tabBarLabelStyle: { fontFamily: 'Nunito', fontWeight: '900', fontSize: 12 } }}>
  <Tabs.Screen name="index" options={{ title: 'Map', tabBarIcon: ({ color }) => <TabIcon kind="map" color={color ?? '#253348'}/> }}/>
  <Tabs.Screen name="camera" options={{ title: 'Camera', tabBarIcon: ({ color }) => <TabIcon kind="camera" color={color ?? '#253348'}/> }}/>
  <Tabs.Screen name="trips" options={{ title: 'Trips', tabBarIcon: ({ color }) => <TabIcon kind="trips" color={color ?? '#253348'}/> }}/>
  {/*<Tabs.Screen name="friends" options={{ title: 'Friends', tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 22 }}>👥</Text> }}/>*/}
    </Tabs>;
}
