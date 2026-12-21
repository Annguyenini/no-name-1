import { router } from 'expo-router';
import { MapScreen } from '@/map/MapScreen';
import { useOpenAccount } from '@/features/AccountContext';
import { useLocalQuery } from '@/features/use-local-query';
import type { TripRepository } from '@/local/repository';
import { findActiveTrips } from '@/trips/current-trip';
const notices = (repo: TripRepository) => repo.listNotices();
const trips = (repo: TripRepository) => repo.listTrips();
export default function MapTab() {
    const openAccount = useOpenAccount();
    const { value: items } = useLocalQuery(notices, []);
    const { value: saved_trips } = useLocalQuery(trips, []);
  const active_trips = findActiveTrips(saved_trips);

    return <MapScreen active_trips={active_trips} onOpenTrip={trip_id => router.push({ pathname: '/(main)/trip/[id]', params: { id: trip_id } })} onProfile={openAccount} onUpdates={() => router.push('/(main)/updates')} has_unread={items.some(item => !item.read_at)}/>;
}
