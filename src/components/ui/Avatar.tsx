import { Image, StyleSheet, Text, View } from 'react-native';
export function Avatar({ uri, name, size = 52 }: { uri?: string | null; name?: string; size?: number }) {
  return <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
    {uri ? <Image accessibilityLabel="Your avatar" source={{ uri }} style={{ width: '100%', height: '100%', borderRadius: size / 2 }} />
      : <Text style={{ color: '#35225d', fontFamily: 'Nunito', fontWeight: '900', fontSize: size * 0.4 }}>{(name?.trim() || '?').slice(0, 1).toUpperCase()}</Text>}
  </View>;
}
const styles = StyleSheet.create({ avatar: { backgroundColor: '#d8c8ff', borderWidth: 3, borderColor: '#fffdf9', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' } });
