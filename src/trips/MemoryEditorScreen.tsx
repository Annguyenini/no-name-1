import { useEffect, useRef, useState } from 'react';
import { Image, Linking, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useLocalData } from '@/local/LocalDataProvider';
import { assertStorage, chooseTripMedia, discardUncommittedPhoto, isVideoFile, mediaUri, persistTripMedia, PhotoPermissionError, saveErrorMessage } from '@/local/media';
import TripVideo from '@/local/TripVideo';
import { Button, Feedback, Field, Page, ui } from '@/features/ui';
export default function MemoryEditorScreen() {
    const { trip_id, memory_id } = useLocalSearchParams<{
        trip_id: string;
        memory_id?: string;
    }>();
    const repo = useLocalData();
    const [new_id] = useState(() => randomUUID());
    const [uri, setUri] = useState<string | null>(null);
    const [existing_file, setExistingFile] = useState<string | null>(null);
    const [source, setSource] = useState<'library' | 'camera'>('library');
    const [is_video, setIsVideo] = useState(false);
    const [captured_at, setCapturedAt] = useState<string | null>(null);
    const [caption, setCaption] = useState('');
    const [point, setPoint] = useState<{
        latitude: number;
        longitude: number;
    } | null>(null);
    const [busy, setBusy] = useState(false);
    const [loading, setLoading] = useState(true);
    const [message, setMessage] = useState('');
    const [settings, setSettings] = useState(false);
    const lock = useRef(false);
    const mounted = useRef(true);
    useEffect(() => {
        let active = true;
        mounted.current = true;
        async function load() {
            try {
                const trip = await repo.getTrip(trip_id);
                if (!trip)
                    throw new Error('This trip is no longer available.');
                if (memory_id) {
                    const memory = await repo.getMemory(memory_id);
                    if (!memory || memory.owner_id !== repo.user_id || memory.trip_id !== trip_id)
                        throw new Error('This memory cannot be edited.');
                    if (active) {
                        setUri(mediaUri(repo.scope, memory.file_name));
                        setExistingFile(memory.file_name);
                        setSource(memory.source);
                        setIsVideo(isVideoFile(memory.file_name));
                        setCapturedAt(memory.captured_at);
                        setCaption(memory.caption);
                        setPoint(memory.latitude !== null ? { latitude: memory.latitude, longitude: memory.longitude! } : null);
                    }
                }
                const draft = await repo.getPickerDraft();
                const pending = await ImagePicker.getPendingResultAsync();
                if (active && draft?.trip_id === trip_id && (draft.memory_id ?? undefined) === memory_id && pending && 'assets' in pending && !pending.canceled && pending.assets?.[0]) {
                    const pending_asset = pending.assets[0];
                    if (pending_asset.type === 'video' && (pending_asset.duration === null || pending_asset.duration === undefined || pending_asset.duration > 15_000)) {
                        setMessage('Recovered video is longer than 15 seconds or its duration could not be checked. Choose a shorter clip.');
                    } else {
                        setUri(pending_asset.uri);
                        setExistingFile(null);
                        setSource(draft.source);
                        setIsVideo(pending_asset.type === 'video');
                        setCaption(draft.caption);
                        setPoint(null);
                        setCapturedAt(draft.source === 'camera' ? new Date().toISOString() : null);
                        setMessage('Your media selection was recovered. Review it before saving.');
                    }
                }
            }
            catch (failure) {
                if (active)
                    setMessage(saveErrorMessage(failure));
            }
            finally {
                if (active)
                    setLoading(false);
            }
        }
        void load();
        return () => { active = false; mounted.current = false; };
    }, [repo, trip_id, memory_id]);
    async function selectMedia(next_source: 'library' | 'camera', media_type: 'images' | 'videos') {
        if (lock.current)
            return;
        lock.current = true;
        setBusy(true);
        setMessage('');
        setSettings(false);
        try {
            await repo.rememberPicker({ trip_id, memory_id: memory_id ?? null, source: next_source, caption });
            const asset = await chooseTripMedia(next_source, media_type);
            if (!mounted.current)
                return;
            if (asset) {
                setUri(asset.uri);
                setExistingFile(null);
                setSource(next_source);
                setIsVideo(media_type === 'videos' || asset.type === 'video');
                setCapturedAt(next_source === 'camera' ? new Date().toISOString() : null);
                setPoint(null);
            }
            else
                await repo.clearPickerDraft();
        }
        catch (failure) {
            if (mounted.current) {
                setMessage(saveErrorMessage(failure));
                setSettings(failure instanceof PhotoPermissionError && failure.can_open_settings);
            }
        }
        finally {
            lock.current = false;
            if (mounted.current)
                setBusy(false);
        }
    }
    async function attachLocation() {
        if (lock.current)
            return;
        lock.current = true;
        setBusy(true);
        setMessage('');
        try {
            let permission = await Location.getForegroundPermissionsAsync();
            if (!permission.granted && permission.canAskAgain)
                permission = await Location.requestForegroundPermissionsAsync();
            if (!permission.granted) {
                setSettings(!permission.canAskAgain);
                throw new Error('Location access is off. You can still save this photo without a location.');
            }
            const value = await Promise.race([Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), new Promise<never>((_, reject) => setTimeout(() => reject(new Error('No location was received. You can still save without it.')), 12000))]);
            if (mounted.current)
                setPoint({ latitude: value.coords.latitude, longitude: value.coords.longitude });
        }
        catch (failure) {
            if (mounted.current)
                setMessage(saveErrorMessage(failure));
        }
        finally {
            lock.current = false;
            if (mounted.current)
                setBusy(false);
        }
    }
    async function save() {
        if (lock.current)
            return;
        if (!uri) {
            setMessage('Choose a photo or take a new one first.');
            return;
        }
        lock.current = true;
        setBusy(true);
        setMessage('');
        let added_file: string | null = null;
        try {
            assertStorage();
            let file_name = existing_file;
            if (!file_name) {
                const saved = await persistTripMedia(repo.scope, uri, is_video);
                added_file = saved.file_name;
                file_name = saved.file_name;
            }
            await repo.saveMemory({ id: memory_id ?? new_id, trip_id, caption, file_name, source, captured_at, latitude: point?.latitude ?? null, longitude: point?.longitude ?? null });
            added_file = null;
            if (mounted.current)
                router.back();
        }
        catch (failure) {
            if (added_file)
                discardUncommittedPhoto(repo.scope, added_file);
            if (mounted.current)
                setMessage(saveErrorMessage(failure));
        }
        finally {
            lock.current = false;
            if (mounted.current)
                setBusy(false);
        }
    }
    return <Page title={memory_id ? 'Edit this memory' : 'Keep this moment'} back><Feedback text={message}/><View style={ui.row}><View style={{ flex: 1 }}><Button title="▣ Photo library" secondary disabled={busy || loading} onPress={() => { void selectMedia('library', 'images'); }}/></View><View style={{ flex: 1 }}><Button title="▶ Video library" secondary disabled={busy || loading} onPress={() => { void selectMedia('library', 'videos'); }}/></View></View><View style={ui.row}><View style={{ flex: 1 }}><Button title="📷 Take photo" secondary disabled={busy || loading} onPress={() => { void selectMedia('camera', 'images'); }}/></View><View style={{ flex: 1 }}><Button title="● Record video · 15s max" secondary disabled={busy || loading} onPress={() => { void selectMedia('camera', 'videos'); }}/></View></View>
    {uri ? is_video ? <TripVideo uri={uri} style={{ width: '100%', height: 250, borderRadius: 24 }}/> : <Image accessibilityLabel="Selected photo preview" source={{ uri }} style={{ width: '100%', height: 250, borderRadius: 24 }} resizeMode="cover"/> : <View style={[ui.card, { minHeight: 160, justifyContent: 'center' }]}><Text style={[ui.copy, { textAlign: 'center' }]}>Choose a photo or video, or capture a new moment. Videos must be 15 seconds or shorter.</Text></View>}
    <Field label="Add a note" placeholder="A good little detour…" value={caption} onChangeText={setCaption} multiline editable={!busy}/>
    <View style={ui.card}><Text style={ui.label}>{point ? 'Location attached' : 'No location attached'}</Text>{point && <Text style={ui.copy}>{point.latitude.toFixed(5)}, {point.longitude.toFixed(5)}</Text>}
      <Button title="Use current location · optional" secondary disabled={busy || loading} onPress={() => { void attachLocation(); }}/>{point && <Button title="Remove location" secondary disabled={busy} onPress={() => setPoint(null)}/>}<Text style={ui.small}>Library photos never use your current location automatically. This button attaches where you are now.</Text></View>
    {settings && <Button title="Open Settings" secondary disabled={busy} onPress={() => { void Linking.openSettings().catch(() => setMessage('Open your phone settings manually to change permissions.')); }}/>}
    <Button title={memory_id ? 'Save changes' : 'Save to trip'} busy={busy} disabled={loading || !uri} onPress={() => { void save(); }}/><Text style={ui.small}>Saved on this phone. Photos and videos are not uploaded to a server yet. If storage is full, nothing is saved.</Text>
  </Page>;
}
