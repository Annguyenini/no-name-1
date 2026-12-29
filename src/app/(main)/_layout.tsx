import { useCallback, useEffect, useState } from 'react';
import { router, Stack } from 'expo-router';
import { ProfileHome } from '@/profile/ProfileHome';
import { useProfile } from '@/profile/ProfileProvider';
import { LocalDataProvider, useLocalData } from '@/local/LocalDataProvider';
import { CurrentTripProvider } from '@/trips/CurrentTripProvider';
import { LocationTrackingProvider } from '@/map/LocationTrackingProvider';
import {
  markAnnouncementPopupSeen,
  syncAppAnnouncements,
  type AppAnnouncement,
} from '@/social/announcements';
import { AnnouncementModal } from '@/social/AnnouncementModal';
import { useThemeTokens } from '@/hooks/use-theme';

function AnnouncementSync() {
  const repo = useLocalData();
  const { profile } = useProfile();
  const user_id = profile?.id || repo.user_id;
  const [pending_popup, setPendingPopup] = useState<AppAnnouncement | null>(null);

  useEffect(() => {
    if (!user_id) return;
    let active = true;
    void syncAppAnnouncements(repo, user_id)
      .then((next) => {
        if (active && next) {
          setPendingPopup(next);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [repo, user_id]);

  const handleDismiss = useCallback(() => {
    const current = pending_popup;
    setPendingPopup(null);
    if (current && user_id) {
      void markAnnouncementPopupSeen(user_id, current).catch(() => undefined);
    }
  }, [pending_popup, user_id]);

  const handleOpenUpdates = useCallback(() => {
    const current = pending_popup;
    setPendingPopup(null);
    if (current && user_id) {
      void markAnnouncementPopupSeen(user_id, current).catch(() => undefined);
    }
    router.push('/(main)/updates');
  }, [pending_popup, user_id]);

  return (
    <AnnouncementModal
      announcement={pending_popup}
      onDismiss={handleDismiss}
      onOpenUpdates={handleOpenUpdates}
    />
  );
}

export default function MainLayout() {
  const tokens = useThemeTokens();
  return (
    <ProfileHome>
      <LocalDataProvider>
        <AnnouncementSync />
        <CurrentTripProvider>
          <LocationTrackingProvider>
            <Stack
              screenOptions={{
                headerShown: false,
                animation: 'slide_from_right',
                contentStyle: { backgroundColor: tokens.colors.background },
              }}
            />
          </LocationTrackingProvider>
        </CurrentTripProvider>
      </LocalDataProvider>
    </ProfileHome>
  );
}
