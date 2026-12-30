import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications/build/NotificationChannelManager.types';
import { router } from 'expo-router';
import {
  ensureUserDeviceRegistered,
  updateUserDevice,
} from '@/backend/api/user-devices';
import { buildDeviceExtra } from '@/backend/utils/device-id';

let handler_configured = false;
let last_synced_token_key = '';

export function configureNotificationHandler(): void {
  if (handler_configured || Platform.OS === 'web') {
    return;
  }
  handler_configured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

async function ensureAndroidNotificationChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'General',
      importance: AndroidImportance.DEFAULT,
      lightColor: '#D46D44',
    });
  } catch {
    // Channel setup fails safely on older dev builds until rebuilt.
  }
}

function getEasProjectId(): string | null {
  const from_expo = Constants.expoConfig?.extra?.eas?.projectId;
  if (typeof from_expo === 'string' && from_expo.trim()) {
    return from_expo.trim();
  }
  const from_eas = Constants.easConfig?.projectId;
  if (typeof from_eas === 'string' && from_eas.trim()) {
    return from_eas.trim();
  }
  return null;
}

export async function registerForExpoPushToken(): Promise<string | null> {
  if (Platform.OS === 'web' || !Device.isDevice) {
    return null;
  }

  try {
    const existing = await Notifications.getPermissionsAsync();
    let status = existing.status;

    if (status !== 'granted' && existing.canAskAgain) {
      const requested = await Notifications.requestPermissionsAsync();
      status = requested.status;
    }

    if (status !== 'granted') {
      return null;
    }

    const project_id = getEasProjectId();
    if (!project_id) {
      if (__DEV__) {
        console.warn('[push] Missing EAS projectId; cannot fetch Expo push token.');
      }
      return null;
    }

    const token_response = await Notifications.getExpoPushTokenAsync({
      projectId: project_id,
    });
    const push_token = token_response.data?.trim();
    return push_token || null;
  } catch (error: unknown) {
    if (__DEV__) {
      console.warn('[push] Could not get Expo push token:', error);
    }
    return null;
  }
}

async function syncDeviceAndPushToken(
  user_id: string,
  push_token: string | null,
  signal?: AbortSignal,
): Promise<void> {
  const base_extra = buildDeviceExtra();
  const extra: Record<string, unknown> = push_token
    ? { ...base_extra, push_token, push_provider: 'expo' }
    : base_extra;

  const result = await ensureUserDeviceRegistered(extra, signal);
  if (result.status === 'exists' && push_token) {
    const token_key = `${user_id}:${result.device_id}:${push_token}`;
    if (token_key === last_synced_token_key) {
      return;
    }
    await updateUserDevice(
      {
        device_id: result.device_id,
        extra,
      },
      signal,
    );
    last_synced_token_key = token_key;
    if (__DEV__) {
      console.log('[push] Updated device push_token');
    }
  } else if (result.status === 'created' && push_token) {
    last_synced_token_key = `${user_id}:${result.device_id}:${push_token}`;
    if (__DEV__) {
      console.log('[push] Registered device with push_token');
    }
  }
}

function handleNotificationTap(response: Notifications.NotificationResponse): void {
  const data = response.notification.request.content.data;
  if (data && typeof data === 'object') {
    const trip_id = (data as Record<string, unknown>).trip_id;
    if (typeof trip_id === 'string' && trip_id.trim()) {
      router.push({ pathname: '/(main)/trip/[id]', params: { id: trip_id.trim() } });
      return;
    }
    const route = (data as Record<string, unknown>).route;
    if (route === 'updates') {
      router.push('/(main)/updates');
      return;
    }
  }
  router.push('/(main)/updates');
}

export function resetPushTokenSyncCache(): void {
  last_synced_token_key = '';
}

/**
 * Registers the user's device, requests push permission on physical devices,
 * syncs the Expo push token to `/user-devices/device`, and listens for token
 * rotations and notification taps. Returns a cleanup function.
 */
export function setupPushNotificationsForUser(
  user_id: string,
  signal?: AbortSignal,
): () => void {
  if (Platform.OS === 'web') {
    return () => undefined;
  }

  configureNotificationHandler();
  let disposed = false;

  void (async () => {
    try {
      await ensureAndroidNotificationChannel();
      if (disposed || signal?.aborted) return;

      const push_token = await registerForExpoPushToken();
      if (disposed || signal?.aborted) return;

      await syncDeviceAndPushToken(user_id, push_token, signal);
    } catch (error: unknown) {
      if (__DEV__ && !signal?.aborted) {
        console.warn('[push] Setup failed:', error);
      }
    }
  })();

  let token_sub: Notifications.EventSubscription | null = null;
  let response_sub: Notifications.EventSubscription | null = null;

  try {
    token_sub = Notifications.addPushTokenListener(() => {
      if (disposed || signal?.aborted) return;
      void (async () => {
        try {
          const project_id = getEasProjectId();
          if (!project_id) return;
          const next = (await Notifications.getExpoPushTokenAsync({ projectId: project_id })).data?.trim();
          if (!next || disposed || signal?.aborted) return;
          await syncDeviceAndPushToken(user_id, next, signal);
        } catch {
          // Ignore transient token refresh failures.
        }
      })();
    });

    response_sub = Notifications.addNotificationResponseReceivedListener(handleNotificationTap);
  } catch (error: unknown) {
    if (__DEV__) {
      console.warn('[push] Listeners unavailable (rebuild dev client):', error);
    }
  }

  return () => {
    disposed = true;
    token_sub?.remove();
    response_sub?.remove();
  };
}
