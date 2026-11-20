import { Image, StyleSheet, Text, View } from 'react-native';

// Decorative globe only; never represents the device's current location.
export function GlobeBackdrop({ stickers = false, expanded = false }: { stickers?: boolean; expanded?: boolean }) {
  return <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.stage}>
    <Image source={require('../../assets/images/onboarding-globe.png')} style={[styles.globe, expanded && styles.expanded]} resizeMode="contain" />
    {stickers && <><Text style={styles.wave}>👋</Text><Text style={styles.star}>✨</Text><Text style={styles.heart}>💜</Text></>}
  </View>;
}
const styles = StyleSheet.create({
  stage: { alignItems: 'center', justifyContent: 'center', width: '100%', minHeight: 260 },
  globe: { width: '100%', height: 275 }, wave: { position: 'absolute', left: '8%', top: 15, fontSize: 36, transform: [{ rotate: '-18deg' }] },
  expanded: { height: 380 },
  star: { position: 'absolute', right: '8%', top: 35, fontSize: 32 }, heart: { position: 'absolute', right: '12%', bottom: 5, fontSize: 30 },
});
