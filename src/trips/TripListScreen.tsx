import { MotionPressable as Pressable } from '@/features/MotionPressable';
import { useMemo } from 'react';
import { ActivityIndicator,  Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useQuery } from '@powersync/react-native';
import { router } from 'expo-router';
import { useLocalData } from '@/local/LocalDataProvider';
import type { TripRepository } from '@/local/repository';
import { useLocalQuery } from '@/features/use-local-query';
import {
  list_trips_sql,
  mapPowerSyncTrip,
  type PowerSyncTripRow,
} from '@/powersync/trips';
import { useTripCoverUris } from '@/powersync/use-trip-cover-uris';
import { Button, Empty, Feedback, Page, TripPreview, ui } from '@/features/ui';
import { formatTripDateTime } from './trip-date-time';
const getDraft = async (repo: TripRepository) => repo.getPickerDraft();
export default function TripListScreen() {
    const repo = useLocalData();
    const { data: trip_rows, isLoading: trips_loading, error: trips_error } = useQuery<PowerSyncTripRow>(list_trips_sql);
    const { value: draft } = useLocalQuery(getDraft, null);
    const trips = useMemo(() => trip_rows.map(mapPowerSyncTrip), [trip_rows]);
    const cover_uris = useTripCoverUris(repo.scope, trips);
    const loading = trips_loading;
    const error = trips_error ? trips_error.message : '';
    return <Page title="Your trips" action={<Button title="＋ New" onPress={() => router.push('/(main)/create-trip')}/>}>
    <Feedback text={error}/>{draft && <Button title="Resume photo selection" secondary onPress={() => router.push({ pathname: '/(main)/memory', params: { trip_id: draft.trip_id, ...(draft.memory_id ? { memory_id: draft.memory_id } : {}) } })}/>}{loading && <ActivityIndicator color="#8b80ff"/>}
    {!loading && trips.length === 0 && <Empty symbol="✳" title="Your next adventure starts here" body="Create a trip and keep its memories on your phone, even without a connection."/>}
    {trips.map(trip => {
      const cover_uri = cover_uris[trip.id] ?? null;
      return <Pressable key={trip.id} accessibilityRole="button" accessibilityLabel={`Open trip ${trip.name}`} onPress={() => router.push({ pathname: '/(main)/trip/[id]', params: { id: trip.id } })} style={ui.card}>{cover_uri ? <Image accessibilityLabel={`${trip.name} cover`} source={{ uri: cover_uri }} cachePolicy="memory-disk" contentFit="cover" style={{ width: '100%', height: 195, borderRadius: 16 }} /> : <TripPreview />}<Text style={ui.title}>{trip.name}</Text><View style={[ui.row, { justifyContent: 'space-between' }]}><Text style={ui.small}>{trip.memory_count ?? 0} memories</Text></View>{!!trip.start_date && <Text style={ui.small}>{formatTripDateTime(trip.start_date)}{trip.end_date ? ` → ${formatTripDateTime(trip.end_date, true)}` : ''}</Text>}</Pressable>;
    })}
    <Text style={ui.small}>Your trips stay on this phone. Open a trip to check individual media upload status.</Text>
  </Page>;
}
