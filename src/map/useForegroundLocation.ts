import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import * as Location from 'expo-location';
import { permissionPhase, validPosition } from './location-state';
import type { LocationPhase, MapPosition } from './map.types';

export function useForegroundLocation() {
  const [phase, setPhase] = useState<LocationPhase>('checking');
  const [position, setPosition] = useState<MapPosition | null>(null);
  const generation = useRef(0);
  const subscription = useRef<Location.LocationSubscription | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending_request = useRef(false);
  const mounted = useRef(false);

  const stop = useCallback(() => {
    generation.current += 1;
    subscription.current?.remove(); subscription.current = null;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const check = useCallback(async function checkLocation(request_permission = false) {
    if (pending_request.current || !mounted.current) return;
    stop();
    const attempt = generation.current;
    const current = () => generation.current === attempt;
    try {
      let permission = await Location.getForegroundPermissionsAsync();
      if (!current()) return;
      setPosition(null); setPhase('checking');
      if (request_permission && !permission.granted && permission.canAskAgain) {
        pending_request.current = true;
        try { permission = await Location.requestForegroundPermissionsAsync(); }
        finally { pending_request.current = false; }
        // A permission prompt may background the app. Recheck after returning,
        // even if the active event arrived before the permission promise resolved.
        if (!current()) {
          if (mounted.current && AppState.currentState === 'active') void checkLocation();
          return;
        }
      }
      if (!current()) return;
      const next_phase = permissionPhase(permission);
      setPhase(next_phase);
      if (!permission.granted) return;
      if (!(await Location.hasServicesEnabledAsync())) { if (current()) setPhase('services-off'); return; }
      if (!current()) return;
      timer.current = setTimeout(() => {
        if (current()) { stop(); setPosition(null); setPhase('timeout'); }
      }, 20000);
      // Android's balanced priority can wait on network positioning without
      // requesting GPS, so emulator GPS fixes may never reach this subscription.
      const watch = await Location.watchPositionAsync({
        accuracy: Platform.OS === 'android' ? Location.Accuracy.High : Location.Accuracy.Balanced,
        distanceInterval: 10,
        timeInterval: 3000,
      }, result => {
        if (!current()) return;
        const next = { latitude: result.coords.latitude, longitude: result.coords.longitude, accuracy: result.coords.accuracy };
        if (!validPosition(next)) return;
        if (timer.current) clearTimeout(timer.current);
        timer.current = null;
        setPosition(next); setPhase('ready');
      }, () => { if (current()) { stop(); setPosition(null); setPhase('error'); } });
      if (!current()) watch.remove(); else subscription.current = watch;
    } catch { if (current()) { stop(); setPosition(null); setPhase('error'); } }
  }, [stop]);

  useEffect(() => {
    mounted.current = true;
    // Synchronizes with an asynchronous OS permission/location source, not derived render state.
    void check();
    const listener = AppState.addEventListener('change', state => {
      // Native permission dialogs can make iOS temporarily inactive.
      if (state === 'active') { if (!pending_request.current) void check(); }
      else if (state === 'background') { stop(); setPosition(null); setPhase('checking'); }
    });
    return () => { mounted.current = false; listener.remove(); stop(); };
  }, [check, stop]);
  return { phase, position, retry: () => { void check(); }, requestAccess: () => { void check(true); } };
}
