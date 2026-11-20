import { Linking, StyleSheet, Text } from 'react-native';
import { useState } from 'react';
import { CenteredDialog } from '@/components/ui/CenteredDialog';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import type { LocationPhase } from './map.types';

export function LocationAccessDialog({ phase, onRequest, onRetry }: {
  phase: LocationPhase; onRequest: () => void; onRetry: () => void;
}) {
  const [settings_error, setSettingsError] = useState('');
  const [deferred, setDeferred] = useState(false);
  if (phase === 'ready') return null;
  const is_waiting = phase === 'checking' || phase === 'locating';
  const needs_settings = phase === 'blocked' || phase === 'services-off';
  const title = phase === 'prompt' && !deferred ? 'Let’s find you.' : phase === 'denied' || phase === 'blocked' || (phase === 'prompt' && deferred) ? 'A little lost without you.'
    : phase === 'services-off' ? 'Turn location on.' : is_waiting ? 'Finding your spot…' : 'Still looking for you.';
  const message = phase === 'prompt' && !deferred ? 'Allow location while using the app to see where you are on the map.'
    : phase === 'denied' || phase === 'blocked' || (phase === 'prompt' && deferred) ? 'Location access is needed to open your map. Turn it on to continue.'
    : phase === 'services-off' ? 'Enable your phone’s Location Services, then return here and try again.'
    : is_waiting ? 'Your map opens once your phone finds your location.' : 'We couldn’t get your location. Check your signal and try again.';
  async function openSettings() {
    try { setSettingsError(''); await Linking.openSettings(); }
    catch { setSettingsError('Open your phone’s Settings manually to allow location.'); }
  }
  return <CenteredDialog><Text style={styles.emoji}>{phase === 'denied' || phase === 'blocked' ? '🥺' : '🌍'}</Text>
    <Text accessibilityRole="header" style={styles.title}>{title}</Text><Text style={styles.copy}>{message}</Text>
    <PrimaryButton label={is_waiting ? 'Finding you…' : needs_settings ? 'Open Settings' : phase === 'prompt' || phase === 'denied' ? 'Enable location ↗' : 'Try again'}
      busy={is_waiting} onPress={needs_settings ? () => { void openSettings(); } : phase === 'prompt' || phase === 'denied' ? onRequest : onRetry} />
    {phase === 'prompt' && !deferred && <PrimaryButton label="Not now" secondary onPress={() => setDeferred(true)} />}
    {phase === 'services-off' && <PrimaryButton label="Check again" onPress={onRetry} secondary />}
    {!!settings_error && <Text accessibilityRole="alert" style={styles.copy}>{settings_error}</Text>}
    <Text style={styles.note}>Your globe stays here until you’re ready.</Text>
  </CenteredDialog>;
}
const styles = StyleSheet.create({ emoji: { fontSize: 40, textAlign: 'center' }, title: { fontFamily: 'Nunito', fontSize: 26, fontWeight: '900', textAlign: 'center', color: '#202b53' },
  copy: { fontFamily: 'Nunito', fontSize: 14, lineHeight: 21, textAlign: 'center', color: '#626b86' }, note: { fontSize: 12, textAlign: 'center', color: '#626b86' } });
