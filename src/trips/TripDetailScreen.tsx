import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useQuery } from '@powersync/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useLocalData } from '@/local/LocalDataProvider';
import type { Memory, TripRepository } from '@/local/repository';
import { isVideoFile, mediaUri, saveErrorMessage } from '@/local/media';
import TripVideo from '@/local/TripVideo';
import {
  mapPowerSyncTrip,
  type PowerSyncTripRow,
  deletePowerSyncTrip,
} from '@/powersync/trips';
import {
  deleteTripContentCard,
  list_trip_content_cards_sql,
  mapTripContentCard,
  mapTripContentFile,
  type PowerSyncTripContentCardRow,
  type PowerSyncTripContentFileRow,
} from '@/powersync/trip-content';
import { getTripContentFileAccessUrl } from '@/powersync/trip-content-upload';
import { useProfile } from '@/profile/ProfileProvider';
import { useLocalQuery } from '@/features/use-local-query';
import { Button, Empty, Feedback, Page, ui } from '@/features/ui';
import TripMap from './TripMap';
import { formatTripDateTime } from './trip-date-time';
// Fetch all file rows belonging to cards in this trip in one query.
const list_trip_files_sql =
  'SELECT f.id, f.content_id, f.storage_key, f.upload_time, f.last_modify_time, f.meta_data, f.upload_status, f.file_type, f.mime_type FROM trip_content_files f INNER JOIN trip_content_card c ON c.id = f.content_id WHERE c.trip_id = ?';
export default function TripDetailScreen() {
  const { id } = useLocalSearchParams<{
    id: string;
  }>();
  const repo = useLocalData();
  const { profile } = useProfile();
  const owner_id = profile?.id || repo.user_id;
  const [message, setMessage] = useState('');
  const { data: trip_rows, isLoading: trip_loading, error: trip_error } = useQuery<PowerSyncTripRow>(
    'SELECT id, image_cover_key, created_time, ended_time, trip_name, privacy FROM trip WHERE id = ?',
    [id],
  );
  const { data: card_rows, isLoading: cards_loading, error: cards_error } = useQuery<PowerSyncTripContentCardRow>(
    list_trip_content_cards_sql,
    [id],
  );

  const { data: file_rows, isLoading: files_loading, error: files_error } = useQuery<PowerSyncTripContentFileRow>(
    list_trip_files_sql,
    [id],
  );

  // Merge cards and files into one map keyed by card ID.
  const cards_and_files = useMemo(() => {
    const map = new Map<
      string,
      {
        url: string | null;
        card: ReturnType<typeof mapTripContentCard> | null;
        file: ReturnType<typeof mapTripContentFile> | null;
      }
    >();
    for (const card_row of card_rows) {
      if (!map.has(card_row.id)) {
        map.set(card_row.id, {
          url: null,
          card: mapTripContentCard(card_row),
          file: null,
        });
      }
    }
    for (const file_row of file_rows) {
      const file = mapTripContentFile(file_row);
      if (!file.content_id) continue;
      const local_uri = file.meta_data.local_file_name
        ? mediaUri(repo.scope, file.meta_data.local_file_name)
        : null;
      const existing = map.get(file.content_id);
      if (!existing) {
        map.set(file.content_id, { url: local_uri, card: null, file });
      } else if (!existing.file) {
        existing.url = local_uri;
        existing.file = file;
      }
    }
    return map;
  }, [card_rows, file_rows, repo.scope]);

  const trip = useMemo(() => (trip_rows[0] ? mapPowerSyncTrip(trip_rows[0]) : null), [trip_rows]);
  // Signed 1-hour read URLs fetched for files that are not stored on this device.
  const [remote_urls, setRemoteUrls] = useState<Record<string, string>>({});
  // Track file IDs we already requested so the effect does not re-fetch on re-renders.
  const requested_file_ids = useRef<Set<string>>(new Set());

  // Local-first fallback: loop through cards_and_files once and fetch signed URLs only for completed files without a local URI.
  useEffect(() => {
    const missing_files: ReturnType<typeof mapTripContentFile>[] = [];
    for (const { url, file } of cards_and_files.values()) {
      if (!file || url) continue;
      if (file.upload_status !== 'completed') continue;
      if (!file.storage_key || file.storage_key.startsWith('pending:')) continue;
      if (requested_file_ids.current.has(file.id)) continue;
      requested_file_ids.current.add(file.id);
      missing_files.push(file);
    }
    if (missing_files.length === 0) return;
    const controller = new AbortController();
    void Promise.all(
      missing_files.map(async (file) => {
        try {
          const url = await getTripContentFileAccessUrl(
            id,
            file.id,
            file.mime_type,
            controller.signal,
          );
          return [file.id, url] as const;
        } catch {
          // Allow retrying this file on the next render/update if the request failed.
          requested_file_ids.current.delete(file.id);
          return null;
        }
      }),
    ).then((results) => {
      if (controller.signal.aborted) return;
      const updates: Record<string, string> = {};
      for (const entry of results) {
        if (entry) updates[entry[0]] = entry[1];
      }
      if (Object.keys(updates).length > 0) {
        setRemoteUrls((prev) => ({ ...prev, ...updates }));
      }
    });
    return () => controller.abort();
  }, [cards_and_files, id]);

  // Adapt PowerSync cards + files into the Memory shape expected by TripMap and the card list below.
  const memories = useMemo<Memory[]>(() => {
    const list: Memory[] = [];
    for (const { card, file } of cards_and_files.values()) {
      if (!card) continue;
      const created_at = card.meta_data.created_at ?? file?.upload_time ?? '';
      const updated_at = card.meta_data.updated_at ?? file?.last_modify_time ?? created_at;
      list.push({
        id: card.id,
        owner_id: card.owner_id,
        trip_id: card.trip_id,
        caption: card.meta_data.note ?? '',
        file_name: file?.meta_data.local_file_name ?? '',
        source: card.meta_data.source === 'camera' ? 'camera' : 'library',
        captured_at: card.meta_data.captured_at ?? null,
        latitude: typeof card.meta_data.latitude === 'number' ? card.meta_data.latitude : null,
        longitude: typeof card.meta_data.longitude === 'number' ? card.meta_data.longitude : null,
        upload_status: file?.upload_status ?? null,
        created_at,
        updated_at,
        local_version: 1,
        deleted_at: null,
      });
    }
    return list;
  }, [cards_and_files]);
    const query = useCallback(async (r: TripRepository) => ({ invites: await r.listInvites(id) }), [id]);
    const { value: local_data, loading: local_loading, error: local_error } = useLocalQuery(query, { invites: [] } as Awaited<ReturnType<typeof query>>);
    const data = { trip, memories, invites: local_data.invites };
    const loading = trip_loading || cards_loading || files_loading || local_loading;
    const error = trip_error?.message || cards_error?.message || files_error?.message || local_error;
    const editMemory = (memory_id: string) => router.push({ pathname: '/(main)/memory', params: { trip_id: id, memory_id } });
    async function removeTrip() { try {
        await deletePowerSyncTrip(id);
        router.replace('/(main)/(tabs)/trips');
    }
    catch (failure) {
        setMessage(saveErrorMessage(failure));
    } }
    function memoryMenu(memory_id: string) { Alert.alert('Your memory', 'Choose an action.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Edit memory', onPress: () => editMemory(memory_id) }, { text: 'Delete memory', style: 'destructive', onPress: () => Alert.alert('Delete this memory?', 'It will be removed from this trip.', [{ text: 'Keep', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => { void deleteTripContentCard(memory_id).catch(failure => setMessage(saveErrorMessage(failure))); } }]) }]); }
    return <Page title={data.trip?.name ?? 'Your trip'} back><Feedback text={error || message}/>
    {!loading && !data.trip ? <Empty symbol="⌖" title="Trip not available" body="This trip may have been deleted or belongs to another account."/> : data.trip && <>
      <TripMap memories={data.memories} scope={repo.scope} onMemory={editMemory}/><Text style={ui.small}>Only you have access. {data.invites.length ? `${data.invites.length} invitation drafts have not been sent.` : 'No members have been invited.'}</Text>
      {!!data.trip.start_date && <Text style={ui.copy}>{formatTripDateTime(data.trip.start_date)}{data.trip.end_date ? ` → ${formatTripDateTime(data.trip.end_date, true)}` : ''}</Text>}
      <Text style={ui.title}>Memories</Text>{data.memories.length === 0 && <Empty symbol="📷" title="Keep your first moment" body="Choose a photo from your library or take a new one. Add a location if you want it on the map."/>}
        {data.memories.map(memory => {
                // Prefer the local file URI on disk; fall back to the fetched 1-hour signed URL.
                const entry = cards_and_files.get(memory.id);
                const file = entry?.file;
                const uri = entry?.url ?? (file ? remote_urls[file.id] ?? null : null);
                const is_video = file ? file.mime_type === 'video/mp4' : (memory.file_name ? isVideoFile(memory.file_name) : false);
                return <View key={memory.id} style={ui.card}>
        <View style={[ui.row, { justifyContent: 'space-between' }]}><View><Text style={ui.label}>{profile?.display_name || profile?.username}</Text><Text style={ui.small}>{memory.created_at ? new Date(memory.created_at).toLocaleString() : 'Just now'} · {memory.source === 'camera' ? 'Camera' : 'Photo library'}</Text></View>
          {memory.owner_id === owner_id && <Pressable accessibilityRole="button" accessibilityLabel="Memory actions" onPress={() => memoryMenu(memory.id)} style={ui.icon}><Text style={ui.title}>⋮</Text></Pressable>}</View>
        {uri ? is_video ? <TripVideo uri={uri} style={{ width: '100%', height: 220, borderRadius: 18 }}/> : <Pressable accessibilityRole="button" accessibilityLabel="View or edit photo" onPress={() => editMemory(memory.id)}><Image accessibilityLabel="Trip memory photo" source={{ uri, cacheKey: file?.storage_key || file?.id || memory.id }} cachePolicy="memory-disk" contentFit="cover" style={{ width: '100%', height: 220, borderRadius: 18 }}/></Pressable> : file ? <Text style={ui.copy}>Memory file is not available on this phone yet.</Text> : null}
                  {!!memory.caption && <Text style={ui.copy}>{memory.caption}</Text>}<Text style={ui.small}>{memory.latitude === null ? 'No location attached' : `${memory.latitude.toFixed(5)}, ${memory.longitude!.toFixed(5)}`} · {memory.upload_status =="completed"? "Saved":"Waiting to sync" }</Text>
      </View>;
            })}
      <Button title="＋ Add memory" onPress={() => router.push({ pathname: '/(main)/memory', params: { trip_id: id } })}/>
      <Button title="Edit trip details" secondary onPress={() => router.push({ pathname: '/(main)/create-trip', params: { id } })}/>
      {data.invites.length > 0 && <View style={ui.card}><Text style={ui.label}>Invitations · not sent</Text>{data.invites.map(invite => <Text style={ui.copy} key={invite.id}>@{invite.username}</Text>)}</View>}
      <Button title="Delete trip" secondary onPress={() => Alert.alert('Delete this trip?', 'It will be hidden on this phone. Pending files are retained until synchronization rules are connected.', [{ text: 'Keep trip', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => { void removeTrip(); } }])}/>
    </>}
  </Page>;
}
