import { useStatus } from '@powersync/react-native';
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuthSession } from '@/backend/AuthProvider';

export function PowerSyncStatusBanner() {
  const session = useAuthSession();
  const status = useStatus();
  const insets = useSafeAreaInsets();
  const [expanded, setExpanded] = useState(false);

  if (session.status !== 'authenticated') {
    return null;
  }

  const { downloading, uploading, downloadError, uploadError } =
    status.dataFlowStatus;
  const sync_error = uploadError ?? downloadError;

  let label: string | null = null;
  let tone: 'error' | 'syncing' | 'offline' | null = null;
  let error_detail = '';

  if (sync_error) {
    label = 'Sync failed';
    tone = 'error';
    error_detail =
      sync_error instanceof Error && sync_error.message
        ? sync_error.message
        : 'Unable to sync right now.';
  } else if (uploading || downloading) {
    label = 'Syncing…';
    tone = 'syncing';
  } else if (status.connecting) {
    label = 'Connecting';
    tone = 'syncing';
  } else if (!status.connected) {
    label = 'Offline';
    tone = 'offline';
  }

  if (!label || !tone) {
    return null;
  }

  const badge = (
    <View
      style={[
        styles.pill,
        tone === 'error'
          ? styles.error
          : tone === 'syncing'
            ? styles.syncing
            : styles.offline,
      ]}
    >
      {tone === 'syncing' ? (
        <ActivityIndicator size="small" color="#2563eb" style={styles.spinner} />
      ) : (
        <View
          style={[
            styles.dot,
            tone === 'error' ? styles.dot_error : styles.dot_offline,
          ]}
        />
      )}
      <Text style={styles.text}>{label}</Text>
    </View>
  );

  return (
    <View
      pointerEvents="box-none"
      accessibilityLiveRegion="polite"
      style={[styles.container, { top: insets.top + 6 }]}
    >
      {tone === 'error' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}. Tap to ${expanded ? 'hide' : 'view'} details.`}
          onPress={() => setExpanded((value) => !value)}
        >
          {badge}
        </Pressable>
      ) : (
        <View pointerEvents="none">{badge}</View>
      )}

      {tone === 'error' && expanded && (
        <View style={styles.detail_card}>
          <Text style={styles.detail_text}>{error_detail}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    right: 12,
    alignItems: 'flex-end',
    maxWidth: '75%',
    zIndex: 1000,
    gap: 6,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  error: {
    backgroundColor: 'rgba(254, 242, 242, 0.94)',
    borderColor: '#fca5a5',
  },
  syncing: {
    backgroundColor: 'rgba(239, 246, 255, 0.94)',
    borderColor: '#93c5fd',
  },
  offline: {
    backgroundColor: 'rgba(255, 251, 235, 0.94)',
    borderColor: '#fcd34d',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 999,
  },
  dot_error: {
    backgroundColor: '#dc2626',
  },
  dot_offline: {
    backgroundColor: '#d97706',
  },
  spinner: {
    transform: [{ scale: 0.6 }],
    width: 10,
    height: 10,
  },
  text: {
    color: '#1f2937',
    fontSize: 11,
    fontWeight: '600',
  },
  detail_card: {
    backgroundColor: 'rgba(254, 242, 242, 0.97)',
    borderColor: '#fca5a5',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  detail_text: {
    color: '#7f1d1d',
    fontSize: 11,
    lineHeight: 15,
  },
});
