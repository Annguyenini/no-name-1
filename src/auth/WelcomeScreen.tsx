import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GlobeBackdrop } from '@/components/GlobeBackdrop';
import { PrimaryButton } from '@/components/ui/PrimaryButton';

export function WelcomeScreen({ onSignIn, onSignUp }: { onSignIn: () => void; onSignUp: () => void }) {
  return <SafeAreaView style={styles.screen}><ScrollView contentContainerStyle={styles.content}>
    <Text accessibilityRole="header" style={styles.brand}>no name<Text style={styles.spark}> ✳</Text></Text>
    <View style={styles.hero}><GlobeBackdrop stickers /></View>
    <View style={styles.copy}><Text style={styles.pill}>A little closer to your world</Text>
      <Text style={styles.title}>Big world.{ '\n' }Your little corner.</Text>
      <PrimaryButton label="Let's get started ↗" onPress={onSignUp} />
      <PrimaryButton label="I already have an account" onPress={onSignIn} secondary />
      <Text style={styles.note}>Make yourself at home.</Text>
    </View>
  </ScrollView></SafeAreaView>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#c9edff' }, content: { flexGrow: 1, padding: 26, width: '100%', maxWidth: 460, alignSelf: 'center' },
  brand: { fontFamily: 'Nunito', fontSize: 38, fontWeight: '900', color: '#202b53', letterSpacing: -1.5 }, spark: { color: '#ed6987' },
  hero: { flex: 1, justifyContent: 'center', minHeight: 270 }, copy: { gap: 12, paddingBottom: 16 },
  pill: { alignSelf: 'center', backgroundColor: '#ffe57a', padding: 8, borderRadius: 10, fontFamily: 'Nunito', fontWeight: '800', color: '#202b53', transform: [{ rotate: '-3deg' }] },
  title: { fontFamily: 'Nunito', fontWeight: '900', fontSize: 36, lineHeight: 39, color: '#202b53', textAlign: 'center', marginVertical: 10 },
  note: { textAlign: 'center', color: '#52617d', fontFamily: 'Nunito', fontSize: 12 },
});
