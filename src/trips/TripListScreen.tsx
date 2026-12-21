import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import type { TripRepository } from '@/local/repository';
import { useLocalQuery } from '@/features/use-local-query';
import { Button, Chip, Empty, Feedback, Page, TripPreview, palette, ui } from '@/features/ui';
import { formatTripDateTime } from './trip-date-time';
const listTrips = async (repo: TripRepository) => ({ trips: await repo.listTrips(), draft: await repo.getPickerDraft() });
export default function TripListScreen() {
    const { value: data, loading, error } = useLocalQuery(listTrips, { trips: [], draft: null } as Awaited<ReturnType<typeof listTrips>>);
    const trips = data.trips;
    const [filter, setFilter] = useState('all');
    return <Page title="Your trips"><Button title="＋ Create trip" onPress={() => router.push('/(main)/create-trip')}/><View style={ui.row}>{[['all', 'All'], ['local', 'On this phone']].map(([key, label]) => <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: filter === key }} onPress={() => setFilter(key)} style={[ui.button, { flex: 1, backgroundColor: filter === key ? palette.yellow : palette.lavender }]}><Text style={ui.button_text}>{label}</Text></Pressable>)}</View>
    <Feedback text={error}/>{data.draft && <Button title="Resume photo selection" secondary onPress={() => router.push({ pathname: '/(main)/memory', params: { trip_id: data.draft!.trip_id, ...(data.draft!.memory_id ? { memory_id: data.draft!.memory_id } : {}) } })}/>}{loading && <ActivityIndicator color="#8b80ff"/>}
    {!loading && trips.length === 0 && <Empty symbol="✳" title="Your next adventure starts here" body="Create a trip and keep its memories on your phone, even without a connection."/>}
    {trips.map(trip => <Pressable key={trip.id} accessibilityRole="button" accessibilityLabel={`Open trip ${trip.name}`} onPress={() => router.push({ pathname: '/(main)/trip/[id]', params: { id: trip.id } })} style={ui.card}><TripPreview /><Text style={ui.title}>{trip.name}</Text><View style={[ui.row, { justifyContent: 'space-between' }]}><Text style={ui.small}>{trip.memory_count ?? 0} memories · only you</Text><Chip text="Only on this phone"/></View>{!!trip.start_date && <Text style={ui.small}>{formatTripDateTime(trip.start_date)}{trip.end_date ? ` → ${formatTripDateTime(trip.end_date, true)}` : ''}</Text>}</Pressable>)}
    <Text style={ui.small}>Trips and photos are saved locally. Sharing and server sync will be connected later.</Text>
  </Page>;
}
