import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Modal, Pressable, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useQuery } from '@powersync/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useLocalData } from '@/local/LocalDataProvider';
import type { Memory, TripRepository } from '@/local/repository';
import { isVideoFile, saveErrorMessage } from '@/local/media';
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
import {
  downloadTripContentFile,
  getLocalTripContentFileUri,
  isTripContentFileAvailableRemotely,
} from '@/powersync/trip-content-download';
import { useProfile } from '@/profile/ProfileProvider';
import { useLocalQuery } from '@/features/use-local-query';
import { Button, Empty, Feedback, Page, ui } from '@/features/ui';
import TripMap from './TripMap';
import { TripSummaryCard } from './TripSummaryCard';
import { buildTripSummary, type TripSummaryPoint } from './trip-summary';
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
      const local_uri = getLocalTripContentFileUri(repo.scope, file);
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
  // Track which remote files are currently being downloaded to this phone.
  const [downloading_ids, setDownloadingIds] = useState<Record<string, boolean>>({});
  // Active memory card for the in-app actions modal (avoids Android's 3-button Alert.alert limit).
  const [menu_target, setMenuTarget] = useState<{
    memory: Memory;
    file: ReturnType<typeof mapTripContentFile> | null | undefined;
    can_download: boolean;
  } | null>(null);
  // Signed 1-hour read URLs fetched for files that are not stored on this device.
  const [remote_urls, setRemoteUrls] = useState<Record<string, string>>({});
  // Track file IDs we already requested so the effect does not re-fetch on re-renders.
  const requested_file_ids = useRef<Set<string>>(new Set());

  // Local-first fallback: loop through cards_and_files once and fetch signed URLs only for completed files without a local URI.
  useEffect(() => {
    const missing_files: ReturnType<typeof mapTripContentFile>[] = [];
    for (const { url, file } of cards_and_files.values()) {
      if (!file || url) continue;
      if (!isTripContentFileAvailableRemotely(file)) continue;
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

  // Collapse empty tracked GPS cards into a single summary bar so they don't flood the trip list.
  const [show_track_points, setShowTrackPoints] = useState(false);
  // Adapt PowerSync cards + files into the Memory shape expected by TripMap and the card list below.
  const { memories, track_memories } = useMemo<{ memories: Memory[]; track_memories: Memory[] }>(() => {
    const content_list: Memory[] = [];
    const track_list: Memory[] = [];
    for (const { card, file } of cards_and_files.values()) {
      if (!card) continue;
      const created_at = card.meta_data.created_at ?? file?.upload_time ?? '';
      const updated_at = card.meta_data.updated_at ?? file?.last_modify_time ?? created_at;
      const item: Memory = {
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
      };
      const is_empty_track = !file && !item.caption.trim() && card.meta_data.source === 'track';
      if (is_empty_track) {
        track_list.push(item);
      } else {
        content_list.push(item);
      }
    }
    return { memories: content_list, track_memories: track_list };
  }, [cards_and_files]);
    const trip_summary = useMemo(() => {
        const points: TripSummaryPoint[] = [];
        for (const item of [...memories, ...track_memories]) {
            if (item.latitude === null || item.longitude === null) continue;
            points.push({
                id: item.id,
                latitude: item.latitude,
                longitude: item.longitude,
                timestamp: item.captured_at ?? item.created_at ?? null,
            });
        }
        return buildTripSummary(points, memories.length, track_memories.length);
    }, [memories, track_memories]);
    const query = useCallback(async (r: TripRepository) => ({ invites: await r.listInvites(id) }), [id]);
    const { value: local_data, loading: local_loading, error: local_error } = useLocalQuery(query, { invites: [] } as Awaited<ReturnType<typeof query>>);
    const data = { trip, memories, invites: local_data.invites };
    const loading = trip_loading || cards_loading || files_loading || local_loading;
    const error = trip_error?.message || cards_error?.message || files_error?.message || local_error;
    const editMemory = (memory_id: string) => router.push({ pathname: '/(main)/memory', params: { trip_id: id, memory_id } });
    async function downloadFile(file: ReturnType<typeof mapTripContentFile>) {
        if (downloading_ids[file.id]) return;
        setDownloadingIds(prev => ({ ...prev, [file.id]: true }));
        setMessage('');
        try {
            await downloadTripContentFile({
                scope: repo.scope,
                trip_id: id,
                file,
                signed_url: remote_urls[file.id],
            });
        }
        catch (failure) {
            setMessage(saveErrorMessage(failure));
        }
        finally {
            setDownloadingIds(prev => {
                const next = { ...prev };
                delete next[file.id];
                return next;
            });
        }
    }
    async function removeTrip() { try {
        await deletePowerSyncTrip(id);
        router.replace('/(main)/(tabs)/trips');
    }
    catch (failure) {
        setMessage(saveErrorMessage(failure));
    } }
    function memoryMenu(
        memory: Memory,
        file: ReturnType<typeof mapTripContentFile> | null | undefined,
        can_download: boolean,
    ) {
        setMenuTarget({ memory, file, can_download });
    }
    function confirmDeleteMemory(memory_id: string) {
        Alert.alert('Delete this memory?', 'It will be removed from this trip.', [
            { text: 'Keep', style: 'cancel' },
            { text: 'Delete', style: 'destructive', onPress: () => { void deleteTripContentCard(memory_id).catch(failure => setMessage(saveErrorMessage(failure))); } },
        ]);
    }
    return <Page title={data.trip?.name ?? 'Your trip'} back><Feedback text={error || message}/>
    {!loading && !data.trip ? <Empty symbol="⌖" title="Trip not available" body="This trip may have been deleted or belongs to another account."/> : data.trip && <>
      {/*<TripMap memories={data.memories} scope={repo.scope} onMemory={editMemory}/><Text style={ui.small}>Only you have access. {data.invites.length ? `${data.invites.length} invitation drafts have not been sent.` : 'No members have been invited.'}</Text>*/}
      <TripSummaryCard summary={trip_summary}/>
      {trip_summary.geotagged_count >= 2 && (
        <Button
          title="▶ Replay trip in 3D (beta)"
          onPress={() => router.push({ pathname: '/(main)/(tabs)', params: { replay_trip_id: id } })}
        />
      )}
      {!!data.trip.start_date && <Text style={ui.copy}>{formatTripDateTime(data.trip.start_date)}{data.trip.end_date ? ` → ${formatTripDateTime(data.trip.end_date, true)}` : ''}</Text>}
      <Text style={ui.title}>Memories ({data.memories.length})</Text>{data.memories.length === 0 && track_memories.length === 0 && <Empty symbol="📷" title="Keep your first moment" body="Choose a photo from your library or take a new one. Add a location if you want it on the map."/>}
        {data.memories.map(memory => {
                // Prefer the local file URI on disk; fall back to the fetched 1-hour signed URL.
                const entry = cards_and_files.get(memory.id);
                const file = entry?.file;
                const uri = entry?.url ?? (file ? remote_urls[file.id] ?? null : null);
                const is_video = file ? file.mime_type === 'video/mp4' : (memory.file_name ? isVideoFile(memory.file_name) : false);
                const can_download = !entry?.url && !!file && isTripContentFileAvailableRemotely(file);
                const is_downloading = !!file && !!downloading_ids[file.id];
                return <View key={memory.id} style={[ui.card, { padding: 10 }]}>
        <View style={[ui.row, { alignItems: 'center', gap: 10 }]}>
          {uri ? is_video ? (
            <TripVideo uri={uri} style={{ width: 84, height: 84, borderRadius: 14 }}/>
          ) : (
            <Pressable accessibilityRole="button" accessibilityLabel="View or edit photo" onPress={() => editMemory(memory.id)}>
              <Image accessibilityLabel="Trip memory photo" source={{ uri, cacheKey: file?.storage_key || file?.id || memory.id }} cachePolicy="memory-disk" contentFit="cover" style={{ width: 84, height: 84, borderRadius: 14 }}/>
            </Pressable>
          ) : file ? (
            <View style={{ width: 84, height: 84, borderRadius: 14, backgroundColor: '#dfd2ff', alignItems: 'center', justifyContent: 'center' }}>
              <Text style={ui.small}>No file</Text>
            </View>
          ) : null}
          <View style={{ flex: 1, gap: 2 }}>
            <Text numberOfLines={2} style={ui.label}>{memory.caption.trim() || (profile?.display_name || profile?.username || 'Memory')}</Text>
            <Text numberOfLines={1} style={ui.small}>{memory.created_at ? new Date(memory.created_at).toLocaleString() : 'Just now'} · {memory.source === 'camera' ? 'Camera' : 'Library'}</Text>
            <Text numberOfLines={1} style={ui.small}>{memory.latitude === null ? 'No location' : `${memory.latitude.toFixed(4)}, ${memory.longitude!.toFixed(4)}`} · {is_downloading ? 'Downloading…' : memory.upload_status === 'completed' ? 'Saved' : 'Syncing'}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Memory actions" onPress={() => memoryMenu(memory, file, can_download)} style={ui.icon}><Text style={ui.title}>⋮</Text></Pressable>
        </View>
      </View>;
            })}
      {track_memories.length > 0 && (
        <View style={[ui.card, { padding: 12, gap: 8 }]}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: show_track_points }} onPress={() => setShowTrackPoints(value => !value)} style={[ui.row, { justifyContent: 'space-between' }]}>
            <Text style={ui.label}>⌖ {track_memories.length} tracked route {track_memories.length === 1 ? 'point' : 'points'}</Text>
            <Text style={ui.small}>{show_track_points ? 'Hide ⌃' : 'Show ⌄'}</Text>
          </Pressable>
          {show_track_points && track_memories.map(point => (
            <View key={point.id} style={[ui.row, { justifyContent: 'space-between', paddingVertical: 2 }]}>
              <Text numberOfLines={1} style={[ui.small, { flex: 1 }]}>{point.latitude !== null ? `${point.latitude.toFixed(5)}, ${point.longitude!.toFixed(5)}` : 'No coords'} · {point.created_at ? new Date(point.created_at).toLocaleTimeString() : ''}</Text>
              <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                <Pressable accessibilityRole="button" accessibilityLabel="Add content to tracked point" onPress={() => editMemory(point.id)}>
                  <Text style={[ui.small, { color: '#6b5cff', fontWeight: '800' }]}>Add</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Delete tracked point" onPress={() => confirmDeleteMemory(point.id)}>
                  <Text style={[ui.small, { color: '#dc2626' }]}>Delete</Text>
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      )}
      <Button title="＋ Add memory" onPress={() => router.push({ pathname: '/(main)/memory', params: { trip_id: id } })}/>
      <Button title="Edit trip details" secondary onPress={() => router.push({ pathname: '/(main)/create-trip', params: { id } })}/>
      {data.invites.length > 0 && <View style={ui.card}><Text style={ui.label}>Invitations · not sent</Text>{data.invites.map(invite => <Text style={ui.copy} key={invite.id}>@{invite.username}</Text>)}</View>}
      <Button title="Delete trip" secondary onPress={() => Alert.alert('Delete this trip?', 'It will be hidden on this phone. Pending files are retained until synchronization rules are connected.', [{ text: 'Keep trip', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => { void removeTrip(); } }])}/>
    </>}
    <Modal visible={!!menu_target} transparent animationType="fade" onRequestClose={() => setMenuTarget(null)}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(33, 22, 68, 0.35)', justifyContent: 'center', padding: 24 }} onPress={() => setMenuTarget(null)}>
        <Pressable style={[ui.card, { gap: 10 }]} onPress={() => {}}>
          <Text style={ui.title}>Your memory</Text>
          {menu_target?.can_download && menu_target.file && <Button title={downloading_ids[menu_target.file.id] ? 'Downloading…' : 'Download to phone'} secondary disabled={!!downloading_ids[menu_target.file.id]} onPress={() => {
            const target_file = menu_target.file!;
            setMenuTarget(null);
            void downloadFile(target_file);
          }}/>}
          {menu_target && menu_target.memory.owner_id === owner_id && <Button title="Edit memory" secondary onPress={() => {
            const memory_id = menu_target.memory.id;
            setMenuTarget(null);
            editMemory(memory_id);
          }}/>}
          {menu_target && <Button title="Delete memory" secondary onPress={() => {
            const memory_id = menu_target.memory.id;
            setMenuTarget(null);
            confirmDeleteMemory(memory_id);
          }}/>}
          <Button title="Cancel" onPress={() => setMenuTarget(null)}/>
        </Pressable>
      </Pressable>
    </Modal>
  </Page>;
}
