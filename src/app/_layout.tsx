import { DefaultTheme, ThemeProvider, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import {AuthProvider} from '@/backend/AuthProvider'





void SplashScreen.preventAutoHideAsync().catch(() => {});

export default function TabLayout() {
  const [fonts_loaded, font_error] = useFonts({ Nunito: require('../../assets/fonts/Nunito.ttf') });
  useEffect(() => { if (fonts_loaded || font_error) void SplashScreen.hideAsync(); }, [fonts_loaded, font_error]);
  if (!fonts_loaded && !font_error) return null;
  return (
    <ThemeProvider value={{ ...DefaultTheme, colors: { ...DefaultTheme.colors, background: '#c9edff', primary: '#3155ef' } }}>
      <StatusBar style="dark" />
      <AuthProvider>
        <Stack screenOptions = {{ headerShown:false}} />
      </AuthProvider>

    </ThemeProvider>
  );
}
