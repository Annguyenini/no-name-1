import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SignIn, SignUp } from '@/auth';
import { ProfileScreen } from '@/profile/ProfileScreen';
import { configureApi, ApiError } from '@/backend/api/client';
import { auth_api } from '@/backend/api/auth';
import { clearAuthSession } from '@/backend/auth.store';
import { backend_url } from '@/backend/config';
import { useTheme } from '@/hooks/use-theme';
import { WelcomeScreen } from '@/auth/WelcomeScreen';
import { MapScreen } from '@/map/MapScreen';

import {useAuthSession,} from '@/backend/AuthProvider';
import {TokenStorageError,} from '@/backend/utils/token-storage';


configureApi(backend_url);

export default function FrontendScreen() {
  const theme = useTheme();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [welcome, setWelcome] = useState(true);
  const [account, setAccount] = useState(false);
  const session = useAuthSession();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [signup_email, setSignupEmail] = useState('');
  const logout_lock = useRef(false);
  const signed_in = session.status === 'authenticated';
  const controls_disabled = busy || session.session_activity === 'refreshing';

  async function logout() {
    if (
      logout_lock.current ||
      session.session_activity === 'refreshing'
    ) {
      return;
    }

    logout_lock.current = true;
    setBusy(true);
    setMessage('');

    try {
      await auth_api.signOut();
      await clearAuthSession();
      setMessage('You have signed out.');
    } catch (error) {
      if (
        error instanceof ApiError &&
        error.code === 'REFRESH_REJECTED'
      ) {
        setMessage(
          'The refresh token was rejected. Clear the saved session and sign in again.',
        );
      } else if (
        error instanceof ApiError &&
        error.code === 'NO_REFRESH_TOKEN'
      ) {
        setMessage(
          'No refresh token is available. Clear the saved session and sign in again.',
        );
      } else if (
        error instanceof ApiError &&
        error.code === 'AUTH_RETRY_LIMIT'
      ) {
        setMessage(
          'The server still rejected logout after three renewal attempts.',
        );
      } else if (error instanceof TokenStorageError) {
        setMessage(
          'Unable to save or remove session credentials. Unlock your device and retry.',
        );
      } else {
        setMessage(
          'Unable to confirm logout. Check your connection and retry.',
        );
      }
    } finally {
      logout_lock.current = false;
      setBusy(false);
    }
  }

  async function clearSavedSession() {
    if (
      logout_lock.current ||
      session.session_activity === 'refreshing'
    ) {
      return;
    }

    logout_lock.current = true;
    setBusy(true);
    setMessage('');

    try {
      await clearAuthSession();
      setMessage(
        'Local session cleared. Please sign in again. Server logout was not confirmed.',
      );
    } catch {
      setMessage(
        'Unable to remove saved credentials. Please retry.',
      );
    } finally {
      logout_lock.current = false;
      setBusy(false);
    }
  }

  if (!signed_in) {
    if (welcome) return <WelcomeScreen onSignIn={() => { setMode('signin'); setWelcome(false); }} onSignUp={() => { setMode('signup'); setWelcome(false); }} />;
    return <SafeAreaView style={{ flex: 1, backgroundColor: '#c9edff' }}>
      <View style={{ paddingHorizontal: 24, paddingTop: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ fontFamily: 'Nunito', fontSize: 32, fontWeight: '900', color: '#202b53' }}>no name ✳</Text>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => setWelcome(true)} style={{ padding: 14 }}><Text style={{ color: '#202b53' }}>Back</Text></Pressable>
      </View>
      {!!message && <Text accessibilityLiveRegion="polite" style={{ padding: 16, color: '#202b53' }}>{message}</Text>}
      {mode === 'signin' ? <SignIn initial_email={signup_email} onSignedIn={() => { setMessage(''); setAccount(false); }} onBusyChange={setBusy} />
        : <SignUp onBusyChange={setBusy} onSignedUp={email => { setSignupEmail(email); setMode('signin'); setMessage('Account created. Verify your email if required, then sign in.'); }} />}
    </SafeAreaView>;
  }

  if (!account) return <SignedInHome key={session.user?.id ?? 'authenticated'} onAccount={() => setAccount(true)} />;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => setAccount(false)} style={{ paddingVertical: 12 }}><Text style={{ color: theme.text }}>← Back to map</Text></Pressable>
        <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>{signed_in ? 'Your account' : 'Welcome'}</Text>
        {!signed_in && <View style={styles.tabs}>
          {(['signin', 'signup'] as const).map((item) => (
            <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: mode === item, disabled: busy }}
              disabled={busy} onPress={() => { setMode(item); setMessage(''); }}
              style={[styles.tab, { borderColor: theme.text_secondary, backgroundColor: mode === item ? theme.background_selected : theme.background }]}>
              <Text style={{ color: theme.text }}>{item === 'signin' ? 'Sign in' : 'Sign up'}</Text>
            </Pressable>
          ))}
        </View>}
        {!!message && <Text accessibilityLiveRegion="polite" style={{ color: theme.text }}>{message}</Text>}
        {session.session_activity === 'refreshing' && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8,}}>
              <ActivityIndicator color={theme.text} />
              <Text style={{ color: theme.text }}>
                Renewing session…
              </Text>
            </View>
        )}

        {!!session.session_message && (
          <Text
            accessibilityLiveRegion="polite"
            style={{ color: theme.text }}>
            {session.session_message}
          </Text>
        )}
      </View>
      {signed_in ? <ProfileScreen disabled={controls_disabled} onBusyChange={setBusy}>
        {!!session.user?.email && <Text style={{ color: theme.text }}>{session.user.email}</Text>}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: controls_disabled, busy }}
          disabled={controls_disabled}
          onPress={() => { void logout(); }}
          style={[styles.button, {
            backgroundColor: theme.text,
            opacity: controls_disabled ? 0.6 : 1,
          }]}>
          {busy && <ActivityIndicator color={theme.background} />}
          <Text style={{ color: theme.background }}>{busy ? 'Logging out…' : 'Log out'}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: controls_disabled }}
          disabled={controls_disabled}
          onPress={() => { void clearSavedSession(); }}
          style={[styles.button, {
            borderWidth: 1,
            borderColor: theme.text_secondary,
            opacity: controls_disabled ? 0.6 : 1,
          }]}>
          <Text style={{ color: theme.text }}>
            Clear local session and sign in
          </Text>
        </Pressable>
      </ProfileScreen> : mode === 'signin'
        ? <SignIn initial_email={signup_email} onSignedIn={() => { setMessage(''); }} onBusyChange={setBusy} />
        : <SignUp onBusyChange={setBusy} onSignedUp={(email) => {
            setSignupEmail(email); setMode('signin');
            setMessage('Account created. Verify your email if required, then sign in.');
          }} />}
    </SafeAreaView>
  );
}
function SignedInHome({ onAccount }: { onAccount: () => void }) {
  const [profile_ready, setProfileReady] = useState(false);
  const [profile_busy, setProfileBusy] = useState(false);
  return <View style={{ flex: 1, backgroundColor: '#c9edff' }}>
    {profile_ready ? <MapScreen /> : <ProfileScreen onboarding onBusyChange={setProfileBusy} onComplete={() => setProfileReady(true)} />}
    <SafeAreaView pointerEvents="box-none" style={{ position: 'absolute', right: 18, top: 0, zIndex: 10 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Your account" disabled={profile_busy} accessibilityState={{ disabled: profile_busy }} onPress={onAccount}
        style={{ width: 44, height: 44, borderRadius: 16, backgroundColor: '#ffe57a', alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 25, color: '#202b53' }}>☺</Text>
      </Pressable>
    </SafeAreaView>
  </View>;
}
const styles = StyleSheet.create({
  screen: { flex: 1 }, header: { padding: 24, gap: 16, width: '100%', maxWidth: 520, alignSelf: 'center' },
  title: { fontSize: 28, fontWeight: '700' }, tabs: { flexDirection: 'row', gap: 12 },
  tab: { flex: 1, minHeight: 48, borderWidth: 1, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  account: { padding: 24, gap: 20, width: '100%', maxWidth: 480, alignSelf: 'center' },
  button: { minHeight: 48, padding: 14, borderRadius: 12, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 },
});
