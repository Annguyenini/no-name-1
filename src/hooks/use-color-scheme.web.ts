import { useSyncExternalStore } from 'react';
import { useColorScheme as useRNColorScheme } from 'react-native';

/**
 * To support static rendering, this value needs to be re-calculated on the client side for web
 */
export function useColorScheme() {
  const has_hydrated = useSyncExternalStore(subscribe, () => true, () => false);

  const color_scheme = useRNColorScheme();

  if (has_hydrated) {
    return color_scheme;
  }

  return 'light';
}
function subscribe() { return () => {}; }
