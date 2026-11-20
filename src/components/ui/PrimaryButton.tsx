import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

export function PrimaryButton({ label, onPress, disabled = false, busy = false, secondary = false }: {
  label: string; onPress: () => void; disabled?: boolean; busy?: boolean; secondary?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: disabled || busy, busy }}
    disabled={disabled || busy} onPress={onPress}
    style={({ pressed }) => [styles.button, secondary && styles.secondary, (disabled || busy || pressed) && styles.dim]}>
    {busy && <ActivityIndicator color={secondary ? '#3155ef' : '#fff'} />}
    <Text style={[styles.label, secondary && styles.secondary_label]}>{label}</Text>
  </Pressable>;
}
const styles = StyleSheet.create({
  button: { minHeight: 48, borderRadius: 15, padding: 13, backgroundColor: '#3155ef', flexDirection: 'row', gap: 8, justifyContent: 'center', alignItems: 'center' },
  secondary: { backgroundColor: '#f2f4fb' }, dim: { opacity: 0.55 },
  label: { fontFamily: 'Nunito', fontSize: 16, fontWeight: '800', color: '#fff', textAlign: 'center' },
  secondary_label: { color: '#202b53' },
});
