import { DefaultTheme, ThemeProvider, Stack, router, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider, useAuthSession } from '@/backend/AuthProvider';
import { PowerSyncProvider } from '@/powersync/PowerSyncProvider';





void SplashScreen.preventAutoHideAsync().catch(() => {});

export default function TabLayout() {
  const [fonts_loaded, font_error] = useFonts({ Nunito: require('../../assets/fonts/Nunito.ttf') });
  useEffect(() => { if (fonts_loaded || font_error) void SplashScreen.hideAsync(); }, [fonts_loaded, font_error]);
  if (!fonts_loaded && !font_error) return null;
  return (
    <ThemeProvider value={{ ...DefaultTheme, colors: { ...DefaultTheme.colors, background: '#c9edff', primary: '#3155ef' } }}>
      <StatusBar style="dark" />
      <AuthProvider>
        <PowerSyncProvider>
          <AuthenticatedRouter />
        </PowerSyncProvider>
      </AuthProvider>

    </ThemeProvider>
  );
}

function AuthenticatedRouter() {
  const session = useAuthSession();
  const is_authenticated = session.status === 'authenticated';
  const segments = useSegments();
  const first_segment = segments[0] ?? '';

  useEffect(() => {
    if (session.status === 'initializing') return;
    const is_authenticated_route = first_segment === '(main)' || first_segment === 'explore';
    if (is_authenticated && !is_authenticated_route)
      router.replace('/(main)/(tabs)');
    else if (!is_authenticated && is_authenticated_route)
      router.replace('/');
  }, [first_segment, is_authenticated, session.status]);

  return <Stack screenOptions={{ headerShown: false }} />;
}
