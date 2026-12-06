import { router } from 'expo-router';
import { MapScreen } from '@/map/MapScreen';
import { useOpenAccount } from '@/features/AccountContext';
import { useLocalQuery } from '@/features/use-local-query';
import type { TripRepository } from '@/local/repository';
const notices = (repo: TripRepository) => repo.listNotices();
export default function MapTab() {
    const openAccount = useOpenAccount();
    const { value: items } = useLocalQuery(notices, []);
    return <MapScreen onProfile={openAccount} onCreateTrip={() => router.push('/(main)/create-trip')} onUpdates={() => router.push('/(main)/updates')} has_unread={items.some(item => !item.read_at)}/>;
}
