import { useMemo } from 'react';
import { useQuery } from '@powersync/react-native';
import { router } from 'expo-router';
import { MapScreen } from '@/map/MapScreen';
import { useOpenAccount } from '@/features/AccountContext';
import { useLocalQuery } from '@/features/use-local-query';
import type { TripRepository } from '@/local/repository';
import {
  list_trips_sql,
  mapPowerSyncTrip,
  type PowerSyncTripRow,
} from '@/powersync/trips';
import { findActiveTrips } from '@/trips/current-trip';
const notices = (repo: TripRepository) => repo.listNotices();
export default function MapTab() {
    const openAccount = useOpenAccount();
    const { value: items } = useLocalQuery(notices, []);
    const { data: trip_rows } = useQuery<PowerSyncTripRow>(list_trips_sql);
    const saved_trips = useMemo(() => trip_rows.map(mapPowerSyncTrip), [trip_rows]);
  const active_trips = findActiveTrips(saved_trips);

    return <MapScreen active_trips={active_trips} onOpenTrip={trip_id => router.push({ pathname: '/(main)/trip/[id]', params: { id: trip_id } })} onProfile={openAccount} onUpdates={() => router.push('/(main)/updates')} has_unread={items.some(item => !item.read_at)}/>;
}
