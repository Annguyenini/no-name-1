import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SignIn, SignUp } from '@/auth';
import { useAuthSession } from '@/backend/AuthProvider';
import { configureApi } from '@/backend/api/client';
import { backend_url } from '@/backend/config';
import { WelcomeScreen } from '@/auth/WelcomeScreen';
import { Redirect } from 'expo-router';

configureApi(backend_url);
export default function FrontendScreen() {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [welcome, setWelcome] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [signup_email, setSignupEmail] = useState('');
  const session = useAuthSession();
  if (session.status === 'authenticated') return <Redirect href="/(main)/(tabs)" />;
  if (welcome) return <WelcomeScreen onSignIn={() => { setMode('signin'); setWelcome(false); }} onSignUp={() => { setMode('signup'); setWelcome(false); }} />;
  return <SafeAreaView style={{ flex: 1, backgroundColor: '#fff1db' }}>
    <View style={{ paddingHorizontal: 24, paddingTop: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      <Text style={{ fontFamily: 'Nunito', fontSize: 32, fontWeight: '900', color: '#211644' }}>no name ✳</Text>
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => setWelcome(true)} style={{ padding: 14 }}><Text style={{ color: '#211644' }}>Back</Text></Pressable>
    </View>
    {!!message && <Text accessibilityLiveRegion="polite" style={{ padding: 16, color: '#211644' }}>{message}</Text>}
    {mode === 'signin' ? <SignIn initial_email={signup_email} onSignedIn={() => setMessage('')} onBusyChange={setBusy} />
      : <SignUp onBusyChange={setBusy} onSignedUp={email => { setSignupEmail(email); setMode('signin'); setMessage('Account created. Verify your email if required, then sign in.'); }} />}
  </SafeAreaView>;
}
