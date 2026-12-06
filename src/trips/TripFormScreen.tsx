import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import { useLocalData } from '@/local/LocalDataProvider';
import { assertStorage, saveErrorMessage } from '@/local/media';
import { Button, Feedback, Field, Page, ui } from '@/features/ui';
export default function TripFormScreen() {
    const { id } = useLocalSearchParams<{
        id?: string;
    }>();
    const repo = useLocalData();
    const [new_id] = useState(() => randomUUID());
    const [name, setName] = useState('');
    const [start_date, setStartDate] = useState('');
    const [end_date, setEndDate] = useState('');
    const [invitees, setInvitees] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [loading, setLoading] = useState(!!id);
    const lock = useRef(false);
    useEffect(() => { let active = true; if (!id)
        return; repo.getTrip(id).then(trip => { if (!active)
        return; if (!trip)
        throw new Error('This trip is no longer available.'); setName(trip.name); setStartDate(trip.start_date ?? ''); setEndDate(trip.end_date ?? ''); }).catch(() => { if (active)
        setError('Unable to open this trip.'); }).finally(() => { if (active)
        setLoading(false); }); return () => { active = false; }; }, [id, repo]);
    async function save() { if (lock.current)
        return; lock.current = true; setBusy(true); setError(''); try {
        assertStorage();
        if (id)
            await repo.updateTrip(id, name, start_date.trim(), end_date.trim());
        else
            await repo.createTrip({ id: new_id, name, start_date: start_date.trim(), end_date: end_date.trim(), invitees: invitees.split(',').map(value => value.trim()).filter(Boolean) });
        if (id)
            router.back();
        else
            router.replace({ pathname: '/(main)/trip/[id]', params: { id: new_id } });
    }
    catch (failure) {
        setError(saveErrorMessage(failure));
    }
    finally {
        lock.current = false;
        setBusy(false);
    } }
    return <Page title={id ? 'Trip details' : 'A new adventure'} back><Feedback text={error}/><Field label="Trip name" placeholder="e.g. Weekend walk" value={name} onChangeText={setName} editable={!busy && !loading}/>
    <View style={ui.card}><Text style={ui.label}>Dates · optional</Text><Field label="Start date" placeholder="YYYY-MM-DD" value={start_date} onChangeText={setStartDate} editable={!busy && !loading} autoCapitalize="none"/><Field label="End date" placeholder="YYYY-MM-DD" value={end_date} onChangeText={setEndDate} editable={!busy && !loading} autoCapitalize="none"/></View>
    {!id && <View style={ui.card}><Field label="Invite friends · optional" placeholder="username1, username2" value={invitees} onChangeText={setInvitees} autoCapitalize="none" autoCorrect={false} editable={!busy}/><Text style={ui.small}>Invitations are saved as drafts, not sent. Usernames will be verified when sharing is connected.</Text></View>}
    <Text style={ui.copy}>🔒 Only you until shared</Text><Button title={id ? 'Save changes' : 'Create trip'} busy={busy} disabled={loading} onPress={() => { void save(); }}/><Text style={ui.small}>Saved on this phone first. If storage is full, the save is canceled.</Text>
  </Page>;
}
