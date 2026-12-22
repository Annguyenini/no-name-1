import { useCallback, useMemo, useState } from 'react';
import { Alert, Image, Pressable, Text, View } from 'react-native';
import { useQuery } from '@powersync/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useLocalData } from '@/local/LocalDataProvider';
import type { TripRepository } from '@/local/repository';
import { isVideoFile, mediaUri, saveErrorMessage } from '@/local/media';
import TripVideo from '@/local/TripVideo';
import {
  deletePowerSyncTrip,
  mapPowerSyncTrip,
  type PowerSyncTripRow,
} from '@/powersync/trips';
import { useProfile } from '@/profile/ProfileProvider';
import { useLocalQuery } from '@/features/use-local-query';
import { Button, Empty, Feedback, Page, ui } from '@/features/ui';
import TripMap from './TripMap';
import { formatTripDateTime } from './trip-date-time';
export default function TripDetailScreen() {
    const { id } = useLocalSearchParams<{
        id: string;
    }>();
    const repo = useLocalData();
    const { profile } = useProfile();
    const [message, setMessage] = useState('');
    const { data: trip_rows, isLoading: trip_loading, error: trip_error } = useQuery<PowerSyncTripRow>(
      'SELECT id, image_cover_key, created_time, ended_time, trip_name, privacy FROM trip WHERE id = ?',
      [id],
    );
    const trip = useMemo(() => (trip_rows[0] ? mapPowerSyncTrip(trip_rows[0]) : null), [trip_rows]);
    const query = useCallback(async (r: TripRepository) => ({ memories: await r.listMemories(id), invites: await r.listInvites(id) }), [id]);
    const { value: local_data, loading: local_loading, error: local_error } = useLocalQuery(query, { memories: [], invites: [] } as Awaited<ReturnType<typeof query>>);
    const data = { trip, memories: local_data.memories, invites: local_data.invites };
    const loading = trip_loading || local_loading;
    const error = trip_error ? trip_error.message : local_error;
    const editMemory = (memory_id: string) => router.push({ pathname: '/(main)/memory', params: { trip_id: id, memory_id } });
    async function removeTrip() { try {
        await deletePowerSyncTrip(id);
        router.replace('/(main)/(tabs)/trips');
    }
    catch (failure) {
        setMessage(saveErrorMessage(failure));
    } }
    function memoryMenu(memory_id: string) { Alert.alert('Your memory', 'Choose an action.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Edit memory', onPress: () => editMemory(memory_id) }, { text: 'Delete memory', style: 'destructive', onPress: () => Alert.alert('Delete this memory?', 'It will be removed from this trip on your phone.', [{ text: 'Keep', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => { void repo.deleteMemory(memory_id).catch(failure => setMessage(saveErrorMessage(failure))); } }]) }]); }
    return <Page title={data.trip?.name ?? 'Your trip'} back><Feedback text={error || message}/>
    {!loading && !data.trip ? <Empty symbol="⌖" title="Trip not available" body="This trip may have been deleted or belongs to another account."/> : data.trip && <>
      <TripMap memories={data.memories} scope={repo.scope} onMemory={editMemory}/><Text style={ui.small}>Only you have access. {data.invites.length ? `${data.invites.length} invitation drafts have not been sent.` : 'No members have been invited.'}</Text>
      {!!data.trip.start_date && <Text style={ui.copy}>{formatTripDateTime(data.trip.start_date)}{data.trip.end_date ? ` → ${formatTripDateTime(data.trip.end_date, true)}` : ''}</Text>}
      <Text style={ui.title}>Memories</Text>{data.memories.length === 0 && <Empty symbol="📷" title="Keep your first moment" body="Choose a photo from your library or take a new one. Add a location if you want it on the map."/>}
      {data.memories.map(memory => {
                const uri = mediaUri(repo.scope, memory.file_name);
                return <View key={memory.id} style={ui.card}>
        <View style={[ui.row, { justifyContent: 'space-between' }]}><View><Text style={ui.label}>{profile?.display_name || profile?.username}</Text><Text style={ui.small}>{new Date(memory.created_at).toLocaleString()} · {memory.source === 'camera' ? 'Camera' : 'Photo library'}</Text></View>
          {memory.owner_id === repo.user_id && <Pressable accessibilityRole="button" accessibilityLabel="Memory actions" onPress={() => memoryMenu(memory.id)} style={ui.icon}><Text style={ui.title}>⋮</Text></Pressable>}</View>
        {uri ? isVideoFile(memory.file_name) ? <TripVideo uri={uri} style={{ width: '100%', height: 220, borderRadius: 18 }}/> : <Pressable accessibilityRole="button" accessibilityLabel="View or edit photo" onPress={() => editMemory(memory.id)}><Image accessibilityLabel="Trip memory photo" source={{ uri }} style={{ width: '100%', height: 220, borderRadius: 18 }} resizeMode="cover"/></Pressable> : <Text style={ui.copy}>Memory file is missing from this phone.</Text>}
        {!!memory.caption && <Text style={ui.copy}>{memory.caption}</Text>}<Text style={ui.small}>{memory.latitude === null ? 'No location attached' : `${memory.latitude.toFixed(5)}, ${memory.longitude!.toFixed(5)}`} · Saved locally</Text>
      </View>;
            })}
      <Button title="＋ Add memory" onPress={() => router.push({ pathname: '/(main)/memory', params: { trip_id: id } })}/>
      <Button title="Edit trip details" secondary onPress={() => router.push({ pathname: '/(main)/create-trip', params: { id } })}/>
      {data.invites.length > 0 && <View style={ui.card}><Text style={ui.label}>Invitations · not sent</Text>{data.invites.map(invite => <Text style={ui.copy} key={invite.id}>@{invite.username}</Text>)}</View>}
      <Button title="Delete trip" secondary onPress={() => Alert.alert('Delete this trip?', 'It will be hidden on this phone. Pending files are retained until synchronization rules are connected.', [{ text: 'Keep trip', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => { void removeTrip(); } }])}/>
    </>}
  </Page>;
}
