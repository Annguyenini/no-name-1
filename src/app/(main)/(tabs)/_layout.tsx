import { Tabs } from 'expo-router';
import { Text } from 'react-native';
export default function MainTabs() {
    return <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: '#211644', tabBarInactiveTintColor: '#75658d', tabBarActiveBackgroundColor: '#ffe36b', tabBarStyle: { backgroundColor: '#fffdf9', borderTopWidth: 0 }, tabBarItemStyle: { borderRadius: 24, marginHorizontal: 8, marginVertical: 5 }, tabBarLabelStyle: { fontFamily: 'Nunito', fontWeight: '900', fontSize: 12 } }}>
  <Tabs.Screen name="index" options={{ title: 'Map', tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 22 }}>⌖</Text> }}/>
  <Tabs.Screen name="camera" options={{ title: 'Camera', tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 20 }}>📷</Text> }}/>
  <Tabs.Screen name="trips" options={{ title: 'Trips', tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 22 }}>▣</Text> }}/>
  {/*<Tabs.Screen name="friends" options={{ title: 'Friends', tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 22 }}>👥</Text> }}/>*/}
    </Tabs>;
}
