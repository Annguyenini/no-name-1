import { router, useLocalSearchParams } from 'expo-router';
import { MapScreen } from '@/map/MapScreen';
import { useOpenAccount } from '@/features/AccountContext';
import { useLocalQuery } from '@/features/use-local-query';
import type { TripRepository } from '@/local/repository';
import { useCurrentTrip } from '@/trips/CurrentTripProvider';

const notices = (repo: TripRepository) => repo.listNotices();

export default function MapTab() {
  const openAccount = useOpenAccount();
  const { replay_trip_id } = useLocalSearchParams<{ replay_trip_id?: string }>();
  const { value: items } = useLocalQuery(notices, []);
  const { active_trips } = useCurrentTrip();

  return (
    <MapScreen
      active_trips={active_trips}
      replay_trip_id={replay_trip_id}
      onOpenTrip={(trip_id) => router.push({ pathname: '/(main)/trip/[id]', params: { id: trip_id } })}
      onProfile={openAccount}
      onUpdates={() => router.push('/(main)/updates')}
      has_unread={items.some((item) => !item.read_at)}
    />
  );
}
